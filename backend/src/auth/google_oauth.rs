use crate::models::User;
use crate::auth::error_logging::SecureLogger;
use reqwest;
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use std::collections::HashMap;
use jsonwebtoken::{decode, decode_header, Algorithm, DecodingKey, Validation};
use std::time::{SystemTime, UNIX_EPOCH};
use crate::config::models::GoogleOAuthConfig;

#[derive(Debug, Serialize, Deserialize)]
pub struct GoogleUserInfo {
    pub id: String,           // Google user ID
    pub email: String,
    pub name: String,
    pub verified_email: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GoogleTokenResponse {
    pub access_token: String,
    pub token_type: String,
    pub expires_in: i64,
    pub refresh_token: Option<String>,
    pub scope: String,
    pub id_token: Option<String>, // Google returns ID token for OpenID Connect
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GoogleJwks {
    pub keys: Vec<GoogleJwk>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GoogleJwk {
    pub kty: String,
    pub alg: String,
    pub r#use: String,
    pub kid: String,
    pub n: String,
    pub e: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GoogleIdTokenClaims {
    pub iss: String,
    pub aud: String,
    pub sub: String,
    pub email: String,
    pub name: String,
    pub email_verified: bool,
    pub exp: usize,
    pub iat: usize,
}

#[derive(Debug)]
pub enum OAuthError {
    InvalidState,
    CodeExchangeFailed(String),
    UserInfoFetchFailed(String),
    TokenValidationFailed(String),
    DatabaseError(String),
    ConfigurationError(String),
    PkceGenerationError(String),
    NetworkError(String),
    GoogleApiError(String),
    RateLimitExceeded,
    ServiceUnavailable,
    InvalidCredentials,
    EmailNotVerified,
    UserCreationFailed(String),
}

impl std::fmt::Display for OAuthError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            OAuthError::InvalidState => write!(f, "Invalid state parameter"),
            OAuthError::CodeExchangeFailed(msg) => write!(f, "Code exchange failed: {}", msg),
            OAuthError::UserInfoFetchFailed(msg) => write!(f, "User info fetch failed: {}", msg),
            OAuthError::TokenValidationFailed(msg) => write!(f, "Token validation failed: {}", msg),
            OAuthError::DatabaseError(msg) => write!(f, "Database error: {}", msg),
            OAuthError::ConfigurationError(msg) => write!(f, "Configuration error: {}", msg),
            OAuthError::PkceGenerationError(msg) => write!(f, "PKCE generation error: {}", msg),
            OAuthError::NetworkError(msg) => write!(f, "Network error: {}", msg),
            OAuthError::GoogleApiError(msg) => write!(f, "Google API error: {}", msg),
            OAuthError::RateLimitExceeded => write!(f, "Rate limit exceeded"),
            OAuthError::ServiceUnavailable => write!(f, "Service temporarily unavailable"),
            OAuthError::InvalidCredentials => write!(f, "Invalid OAuth credentials"),
            OAuthError::EmailNotVerified => write!(f, "Email not verified by Google"),
            OAuthError::UserCreationFailed(msg) => write!(f, "User creation failed: {}", msg),
        }
    }
}

impl std::error::Error for OAuthError {}

#[derive(Debug)]
pub struct GoogleOAuthService {
    config: GoogleOAuthConfig,
    http_client: reqwest::Client,
}

impl GoogleOAuthService {
    pub fn new(config: GoogleOAuthConfig) -> Result<Self, OAuthError> {
        // Validate configuration
        if config.client_id.is_empty() || config.client_secret.is_empty() {
            return Err(OAuthError::ConfigurationError(
                "Missing required OAuth configuration".to_string()
            ));
        }

        let http_client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(30))
            .build()
            .map_err(|e| OAuthError::ConfigurationError(format!("Failed to create HTTP client: {}", e)))?;

        Ok(Self {
            config,
            http_client,
        })
    }

    /// Log OAuth errors securely without exposing sensitive information
    fn log_oauth_error(&self, operation: &str, error: &str, user_context: Option<&str>) {
        SecureLogger::log_oauth_error(
            operation,
            "oauth_error",
            error,
            user_context,
            None,
        );
    }

    /// Log OAuth errors with additional context
    fn log_oauth_error_with_context(
        &self, 
        operation: &str, 
        error: &str, 
        user_context: Option<&str>,
        http_status: Option<u16>,
        retry_attempt: Option<u32>,
    ) {
        let context = SecureLogger::create_error_context(http_status, retry_attempt, None);
        SecureLogger::log_oauth_error(
            operation,
            "oauth_error",
            error,
            user_context,
            Some(context),
        );
    }

    /// Check if error is retryable
    fn is_retryable_error(&self, error: &reqwest::Error) -> bool {
        if let Some(status) = error.status() {
            // Retry on server errors and rate limiting
            status.is_server_error() || status == reqwest::StatusCode::TOO_MANY_REQUESTS
        } else {
            // Retry on network errors
            error.is_timeout() || error.is_connect()
        }
    }

    /// Generate PKCE code verifier (random string)
    pub fn generate_pkce_verifier() -> String {
        use rand::Rng;
        let mut rng = rand::rng();
        let code_verifier: String = (0..128)
            .map(|_| {
                let chars = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
                chars[rng.random_range(0..chars.len())] as char
            })
            .collect();
        code_verifier
    }

    /// Generate PKCE code challenge from verifier using SHA256
    pub fn generate_pkce_challenge(verifier: &str) -> String {
        use sha2::{Digest, Sha256};
        use base64::{Engine as _, engine::general_purpose};
        let digest = Sha256::digest(verifier.as_bytes());
        general_purpose::URL_SAFE_NO_PAD.encode(digest)
    }

    /// Generate authorization URL with PKCE and state parameter
    pub fn generate_auth_url(&self, state: String, code_challenge: String) -> String {
        let params = vec![
            ("response_type", "code"),
            ("client_id", &self.config.client_id),
            ("redirect_uri", &self.config.redirect_uri),
            ("scope", "openid email profile"),
            ("state", &state),
            ("code_challenge", &code_challenge),
            ("code_challenge_method", "S256"),
        ];

        let query_string = params
            .iter()
            .map(|(key, value)| format!("{}={}", key, urlencoding::encode(value)))
            .collect::<Vec<_>>()
            .join("&");

        format!("{}?{}", self.config.auth_url, query_string)
    }

    /// Exchange authorization code for access token using PKCE with retry logic
    pub async fn exchange_code_for_token(
        &self,
        code: String,
        code_verifier: String,
    ) -> Result<GoogleTokenResponse, OAuthError> {
        let mut params = HashMap::new();
        params.insert("grant_type", "authorization_code");
        params.insert("client_id", &self.config.client_id);
        params.insert("client_secret", &self.config.client_secret);
        params.insert("redirect_uri", &self.config.redirect_uri);
        params.insert("code", &code);
        params.insert("code_verifier", &code_verifier);

        // Retry logic for network failures
        let mut attempts = 0;
        const MAX_RETRIES: u32 = 3;
        
        loop {
            attempts += 1;
            
            let response = match self
                .http_client
                .post(&self.config.token_url)
                .form(&params)
                .send()
                .await
            {
                Ok(response) => response,
                Err(e) => {
                    self.log_oauth_error_with_context(
                        "token_exchange", 
                        &e.to_string(), 
                        Some("network_error"),
                        None,
                        Some(attempts)
                    );
                    
                    if attempts >= MAX_RETRIES || !self.is_retryable_error(&e) {
                        return Err(if e.is_timeout() {
                            OAuthError::NetworkError("Request timeout".to_string())
                        } else if e.is_connect() {
                            OAuthError::ServiceUnavailable
                        } else {
                            OAuthError::CodeExchangeFailed(format!("HTTP request failed: {}", e))
                        });
                    }
                    
                    // Wait before retry (exponential backoff)
                    tokio::time::sleep(std::time::Duration::from_millis(1000 * attempts as u64)).await;
                    continue;
                }
            };

            let status = response.status();
            
            // Handle specific HTTP status codes
            match status {
                reqwest::StatusCode::OK => {
                    // Success - parse response
                    let token_response: GoogleTokenResponse = response
                        .json()
                        .await
                        .map_err(|e| {
                            self.log_oauth_error("token_exchange", &format!("JSON parsing failed: {}", e), None);
                            OAuthError::CodeExchangeFailed(format!("Invalid response format: {}", e))
                        })?;
                    
                    return Ok(token_response);
                },
                reqwest::StatusCode::BAD_REQUEST => {
                    let error_text = response.text().await.unwrap_or_default();
                    self.log_oauth_error_with_context(
                        "token_exchange", 
                        &format!("Bad request: {}", error_text), 
                        None,
                        Some(400),
                        Some(attempts)
                    );
                    
                    // Check for specific OAuth errors
                    if error_text.contains("invalid_grant") {
                        return Err(OAuthError::CodeExchangeFailed("Authorization code expired or invalid".to_string()));
                    } else if error_text.contains("invalid_client") {
                        return Err(OAuthError::InvalidCredentials);
                    } else {
                        return Err(OAuthError::CodeExchangeFailed(format!("Invalid request: {}", error_text)));
                    }
                },
                reqwest::StatusCode::UNAUTHORIZED => {
                    let error_text = response.text().await.unwrap_or_default();
                    self.log_oauth_error_with_context(
                        "token_exchange", 
                        &format!("Unauthorized: {}", error_text), 
                        None,
                        Some(401),
                        Some(attempts)
                    );
                    return Err(OAuthError::InvalidCredentials);
                },
                reqwest::StatusCode::TOO_MANY_REQUESTS => {
                    self.log_oauth_error_with_context(
                        "token_exchange", 
                        "Rate limit exceeded", 
                        None,
                        Some(429),
                        Some(attempts)
                    );
                    
                    if attempts >= MAX_RETRIES {
                        return Err(OAuthError::RateLimitExceeded);
                    }
                    
                    // Wait longer for rate limiting
                    tokio::time::sleep(std::time::Duration::from_secs(2 * attempts as u64)).await;
                    continue;
                },
                _ if status.is_server_error() => {
                    let error_text = response.text().await.unwrap_or_default();
                    self.log_oauth_error("token_exchange", &format!("Server error {}: {}", status, error_text), None);
                    
                    if attempts >= MAX_RETRIES {
                        return Err(OAuthError::ServiceUnavailable);
                    }
                    
                    // Wait before retry
                    tokio::time::sleep(std::time::Duration::from_millis(1000 * attempts as u64)).await;
                    continue;
                },
                _ => {
                    let error_text = response.text().await.unwrap_or_default();
                    self.log_oauth_error("token_exchange", &format!("Unexpected status {}: {}", status, error_text), None);
                    return Err(OAuthError::GoogleApiError(format!("Unexpected response: {} {}", status, error_text)));
                }
            }
        }
    }

    /// Fetch Google's public keys for JWT validation
    pub async fn fetch_google_jwks(&self) -> Result<GoogleJwks, OAuthError> {
        let response = self
            .http_client
            .get(&self.config.jwks_url)
            .send()
            .await
            .map_err(|e| OAuthError::TokenValidationFailed(format!("Failed to fetch JWKS: {}", e)))?;

        if !response.status().is_success() {
            return Err(OAuthError::TokenValidationFailed(format!(
                "JWKS fetch failed with status: {}",
                response.status()
            )));
        }

        let jwks: GoogleJwks = response
            .json()
            .await
            .map_err(|e| OAuthError::TokenValidationFailed(format!("JWKS JSON parsing failed: {}", e)))?;

        Ok(jwks)
    }

    /// Validate Google ID token using Google's public keys
    pub async fn validate_id_token(&self, id_token: &str) -> Result<GoogleIdTokenClaims, OAuthError> {
        // Decode header to get the key ID
        let header = decode_header(id_token)
            .map_err(|e| OAuthError::TokenValidationFailed(format!("Failed to decode token header: {}", e)))?;

        let kid = header.kid.ok_or_else(|| {
            OAuthError::TokenValidationFailed("Token header missing kid field".to_string())
        })?;

        // Fetch Google's public keys
        let jwks = self.fetch_google_jwks().await?;

        // Find the matching key
        let jwk = jwks.keys.iter().find(|key| key.kid == kid)
            .ok_or_else(|| OAuthError::TokenValidationFailed("No matching key found".to_string()))?;

        // Convert JWK to DecodingKey
        let decoding_key = DecodingKey::from_rsa_components(&jwk.n, &jwk.e)
            .map_err(|e| OAuthError::TokenValidationFailed(format!("Failed to create decoding key: {}", e)))?;

        // Set up validation parameters
        let mut validation = Validation::new(Algorithm::RS256);
        validation.set_audience(&[&self.config.client_id]);
        validation.set_issuer(&["https://accounts.google.com"]);

        // Validate and decode the token
        let token_data = decode::<GoogleIdTokenClaims>(id_token, &decoding_key, &validation)
            .map_err(|e| OAuthError::TokenValidationFailed(format!("Token validation failed: {}", e)))?;

        // Additional validation checks
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs() as usize;

        if token_data.claims.exp < now {
            return Err(OAuthError::TokenValidationFailed("Token has expired".to_string()));
        }

        if !token_data.claims.email_verified {
            return Err(OAuthError::TokenValidationFailed("Email not verified by Google".to_string()));
        }

        Ok(token_data.claims)
    }

    /// Fetch user information from Google using access token with retry logic
    pub async fn get_user_info(&self, access_token: &str) -> Result<GoogleUserInfo, OAuthError> {
        // Retry logic for network failures
        let mut attempts = 0;
        const MAX_RETRIES: u32 = 3;
        
        loop {
            attempts += 1;
            
            let response = match self
                .http_client
                .get(&self.config.userinfo_url)
                .bearer_auth(access_token)
                .send()
                .await
            {
                Ok(response) => response,
                Err(e) => {
                    self.log_oauth_error("user_info_fetch", &e.to_string(), Some("network_error"));
                    
                    if attempts >= MAX_RETRIES || !self.is_retryable_error(&e) {
                        return Err(if e.is_timeout() {
                            OAuthError::NetworkError("Request timeout".to_string())
                        } else if e.is_connect() {
                            OAuthError::ServiceUnavailable
                        } else {
                            OAuthError::UserInfoFetchFailed(format!("HTTP request failed: {}", e))
                        });
                    }
                    
                    // Wait before retry
                    tokio::time::sleep(std::time::Duration::from_millis(1000 * attempts as u64)).await;
                    continue;
                }
            };

            let status = response.status();
            
            match status {
                reqwest::StatusCode::OK => {
                    let user_info: GoogleUserInfo = response
                        .json()
                        .await
                        .map_err(|e| {
                            self.log_oauth_error("user_info_fetch", &format!("JSON parsing failed: {}", e), None);
                            OAuthError::UserInfoFetchFailed(format!("Invalid response format: {}", e))
                        })?;

                    // Validate that email is verified
                    if !user_info.verified_email {
                        self.log_oauth_error("user_info_fetch", "Email not verified by Google", Some(&user_info.email));
                        return Err(OAuthError::EmailNotVerified);
                    }

                    // Validate required fields
                    if user_info.email.is_empty() || user_info.id.is_empty() {
                        self.log_oauth_error("user_info_fetch", "Missing required user information", Some(&user_info.email));
                        return Err(OAuthError::UserInfoFetchFailed("Incomplete user information from Google".to_string()));
                    }

                    return Ok(user_info);
                },
                reqwest::StatusCode::UNAUTHORIZED => {
                    self.log_oauth_error("user_info_fetch", "Invalid or expired access token", None);
                    return Err(OAuthError::TokenValidationFailed("Access token invalid or expired".to_string()));
                },
                reqwest::StatusCode::TOO_MANY_REQUESTS => {
                    self.log_oauth_error("user_info_fetch", "Rate limit exceeded", None);
                    
                    if attempts >= MAX_RETRIES {
                        return Err(OAuthError::RateLimitExceeded);
                    }
                    
                    tokio::time::sleep(std::time::Duration::from_secs(2 * attempts as u64)).await;
                    continue;
                },
                _ if status.is_server_error() => {
                    let error_text = response.text().await.unwrap_or_default();
                    self.log_oauth_error("user_info_fetch", &format!("Server error {}: {}", status, error_text), None);
                    
                    if attempts >= MAX_RETRIES {
                        return Err(OAuthError::ServiceUnavailable);
                    }
                    
                    tokio::time::sleep(std::time::Duration::from_millis(1000 * attempts as u64)).await;
                    continue;
                },
                _ => {
                    let error_text = response.text().await.unwrap_or_default();
                    self.log_oauth_error("user_info_fetch", &format!("Unexpected status {}: {}", status, error_text), None);
                    return Err(OAuthError::GoogleApiError(format!("Unexpected response: {} {}", status, error_text)));
                }
            }
        }
    }

    /// Get user info from validated ID token (preferred method)
    pub async fn get_user_info_from_id_token(&self, id_token: &str) -> Result<GoogleUserInfo, OAuthError> {
        let claims = self.validate_id_token(id_token).await?;
        
        Ok(GoogleUserInfo {
            id: claims.sub,
            email: claims.email,
            name: claims.name,
            verified_email: claims.email_verified,
        })
    }

    /// Authenticate or create user based on validated Google user info with comprehensive error handling
    pub async fn authenticate_or_create_user(
        &self,
        user_info: GoogleUserInfo,
        pool: &PgPool,
    ) -> Result<User, OAuthError> {
        // Validate that we have required information
        if user_info.email.is_empty() || user_info.id.is_empty() {
            self.log_oauth_error("user_auth", "Missing required user information", Some(&user_info.email));
            return Err(OAuthError::UserInfoFetchFailed("Missing required user information".to_string()));
        }

        // Validate email format
        if !user_info.email.contains('@') {
            self.log_oauth_error("user_auth", "Invalid email format", Some(&user_info.email));
            return Err(OAuthError::UserInfoFetchFailed("Invalid email format".to_string()));
        }

        // First, try to find user by Google ID with retry logic for database connection issues
        match self.find_user_by_google_id(&user_info.id, pool).await {
            Ok(Some(user)) => {
                // User found by Google ID - return existing user
                return Ok(user);
            },
            Ok(None) => {
                // User not found by Google ID - continue to check by email
            },
            Err(e) => {
                self.log_oauth_error("user_auth", &format!("Database error finding user by Google ID: {}", e), Some(&user_info.email));
                return Err(e);
            }
        }

        // Try to find by email and link Google account
        match self.find_user_by_email(&user_info.email, pool).await {
            Ok(Some(_existing_user)) => {
                // Link Google account to existing user
                match self.link_google_account(&user_info, pool).await {
                    Ok(updated_user) => return Ok(updated_user),
                    Err(e) => {
                        self.log_oauth_error("user_auth", &format!("Failed to link Google account: {}", e), Some(&user_info.email));
                        return Err(e);
                    }
                }
            },
            Ok(None) => {
                // User not found - create new user
            },
            Err(e) => {
                self.log_oauth_error("user_auth", &format!("Database error finding user by email: {}", e), Some(&user_info.email));
                return Err(e);
            }
        }

        // Create new user with Google OAuth
        match self.create_google_user(&user_info, pool).await {
            Ok(new_user) => Ok(new_user),
            Err(e) => {
                self.log_oauth_error("user_auth", &format!("Failed to create new user: {}", e), Some(&user_info.email));
                Err(e)
            }
        }
    }

    /// Find user by Google ID with error handling
    async fn find_user_by_google_id(&self, google_id: &str, pool: &PgPool) -> Result<Option<User>, OAuthError> {
        sqlx::query_as::<_, User>("SELECT * FROM users WHERE google_id = $1")
            .bind(google_id)
            .fetch_optional(pool)
            .await
            .map_err(|e| OAuthError::DatabaseError(format!("Failed to query user by Google ID: {}", e)))
    }

    /// Find user by email with error handling
    async fn find_user_by_email(&self, email: &str, pool: &PgPool) -> Result<Option<User>, OAuthError> {
        sqlx::query_as::<_, User>("SELECT * FROM users WHERE email = $1")
            .bind(email)
            .fetch_optional(pool)
            .await
            .map_err(|e| OAuthError::DatabaseError(format!("Failed to query user by email: {}", e)))
    }

    /// Link Google account to existing user
    async fn link_google_account(&self, user_info: &GoogleUserInfo, pool: &PgPool) -> Result<User, OAuthError> {
        sqlx::query_as::<_, User>(
            "UPDATE users SET google_id = $1, name = COALESCE(NULLIF($2, ''), name), is_google_auth = TRUE
            WHERE email = $3 RETURNING *"
        )
        .bind(&user_info.id)
        .bind(&user_info.name)
        .bind(&user_info.email)
        .fetch_one(pool)
        .await
        .map_err(|e| {
            match e {
                sqlx::Error::RowNotFound => OAuthError::DatabaseError("User not found for linking".to_string()),
                _ => OAuthError::DatabaseError(format!("Failed to link Google account: {}", e))
            }
        })
    }

    /// Create new user with Google OAuth
    async fn create_google_user(&self, user_info: &GoogleUserInfo, pool: &PgPool) -> Result<User, OAuthError> {
        // Check for duplicate email one more time (race condition protection)
        if let Ok(Some(_)) = self.find_user_by_email(&user_info.email, pool).await {
            return Err(OAuthError::UserCreationFailed("Email already exists".to_string()));
        }

        sqlx::query_as::<_, User>(
            "INSERT INTO users (id, email, password_hash, google_id, name, is_local_auth, is_google_auth, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *"
        )
        .bind(uuid::Uuid::new_v4())
        .bind(&user_info.email)
        .bind(None::<String>) // No password for OAuth-only users
        .bind(&user_info.id)
        .bind(&user_info.name)
        .bind(false) // is_local_auth = false for OAuth-only users
        .bind(true)  // is_google_auth = true
        .bind(chrono::Utc::now())
        .fetch_one(pool)
        .await
        .map_err(|e| {
            match e {
                sqlx::Error::Database(db_err) if db_err.constraint().is_some() => {
                    OAuthError::UserCreationFailed("Email already exists".to_string())
                },
                _ => OAuthError::UserCreationFailed(format!("Database error: {}", e))
            }
        })
    }

    /// Complete OAuth flow with token validation
    pub async fn complete_oauth_flow(
        &self,
        code: String,
        code_verifier: String,
        pool: &PgPool,
    ) -> Result<User, OAuthError> {
        // Exchange code for tokens
        let token_response = self.exchange_code_for_token(code, code_verifier).await?;

        // Get user info using the preferred method (ID token validation if available)
        let user_info = if let Some(id_token) = &token_response.id_token {
            // Preferred: Use validated ID token
            self.get_user_info_from_id_token(id_token).await?
        } else {
            // Fallback: Use access token to fetch user info
            self.get_user_info(&token_response.access_token).await?
        };

        // Create or authenticate user
        self.authenticate_or_create_user(user_info, pool).await
    }

    /// Validate state parameter to prevent CSRF attacks
    pub fn validate_state(&self, received_state: &str, expected_state: &str) -> Result<(), OAuthError> {
        if received_state != expected_state {
            return Err(OAuthError::InvalidState);
        }
        Ok(())
    }
}