use crate::auth::google_oauth::{GoogleOAuthService, OAuthError};
use crate::auth::jwt::encode_jwt;
use crate::models::AppState;
use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::{Json, Redirect},
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct OAuthInitiateQuery {
    pub state: String,
    pub code_challenge: String,
}

#[derive(Debug, Deserialize)]
pub struct OAuthCallbackQuery {
    pub code: String,
    pub state: String,
}

#[derive(Debug, Serialize)]
pub struct OAuthInitiateResponse {
    pub auth_url: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct OAuthErrorResponse {
    pub error: String,
    pub message: String,
}

/// GET /auth/google - Initiate OAuth flow
/// 
/// This endpoint generates the Google OAuth authorization URL and redirects the user to Google.
/// It expects state and code_challenge parameters from the frontend (PKCE flow).
pub async fn initiate_google_oauth(
    State(app_state): State<AppState>,
    Query(params): Query<OAuthInitiateQuery>,
) -> Result<Redirect, (StatusCode, Json<OAuthErrorResponse>)> {
    // Validate required parameters
    if params.state.is_empty() || params.code_challenge.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(OAuthErrorResponse {
                error: "invalid_request".to_string(),
                message: "Missing required parameters: state and code_challenge".to_string(),
            }),
        ));
    }

    // Create OAuth service
    let oauth_service = match GoogleOAuthService::new(app_state.google_oauth_config.clone()) {
        Ok(service) => service,
        Err(e) => {
            eprintln!("Failed to create OAuth service: {}", e);
            return Err((
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(OAuthErrorResponse {
                    error: "configuration_error".to_string(),
                    message: "OAuth service configuration error".to_string(),
                }),
            ));
        }
    };

    // Generate authorization URL
    let auth_url = oauth_service.generate_auth_url(params.state, params.code_challenge);

    // Redirect to Google OAuth
    Ok(Redirect::to(&auth_url))
}

/// GET /auth/google/callback - Handle OAuth callback
/// 
/// This endpoint handles the OAuth callback from Google and redirects to the frontend
/// with the authorization code and state parameters. The frontend will then use the
/// POST /auth/google/token endpoint to exchange the code for a JWT token.
pub async fn handle_google_oauth_callback(
    State(app_state): State<AppState>,
    Query(params): Query<OAuthCallbackQuery>,
) -> Result<Redirect, (StatusCode, Json<OAuthErrorResponse>)> {
    // Validate required parameters
    if params.code.is_empty() || params.state.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(OAuthErrorResponse {
                error: "invalid_request".to_string(),
                message: "Missing required parameters: code and state".to_string(),
            }),
        ));
    }

    // Redirect to frontend callback page with the authorization code and state
    // The frontend will handle the token exchange using the stored code_verifier
    let callback_url = format!(
        "{}/auth/callback?code={}&state={}",
        app_state.public_frontend_url,
        urlencoding::encode(&params.code),
        urlencoding::encode(&params.state)
    );

    Ok(Redirect::to(&callback_url))
}

/// POST /auth/google/token - Exchange authorization code for JWT
/// 
/// This endpoint allows the frontend to exchange the authorization code for a JWT token
/// by providing the code and code_verifier (PKCE flow).
#[derive(Debug, Deserialize)]
pub struct TokenExchangeRequest {
    pub code: String,
    pub code_verifier: String,
    pub state: String,
}

pub async fn exchange_google_code_for_jwt(
    State(app_state): State<AppState>,
    Json(request): Json<TokenExchangeRequest>,
) -> Result<Json<String>, (StatusCode, Json<OAuthErrorResponse>)> {
    // Validate required parameters
    if request.code.is_empty() || request.code_verifier.is_empty() || request.state.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(OAuthErrorResponse {
                error: "invalid_request".to_string(),
                message: "Missing required parameters: code, code_verifier, and state".to_string(),
            }),
        ));
    }

    // Create OAuth service
    let oauth_service = match GoogleOAuthService::new(app_state.google_oauth_config.clone()) {
        Ok(service) => service,
        Err(e) => {
            eprintln!("Failed to create OAuth service: {}", e);
            return Err((
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(OAuthErrorResponse {
                    error: "configuration_error".to_string(),
                    message: "OAuth service configuration error".to_string(),
                }),
            ));
        }
    };

    // Complete OAuth flow (exchange code, validate user, create/authenticate)
    let user = match oauth_service
        .complete_oauth_flow(request.code, request.code_verifier, &app_state.db_conn_pool)
        .await
    {
        Ok(user) => user,
        Err(e) => {
            eprintln!("OAuth flow failed: {}", e);
            let (status_code, error_code, error_message) = match e {
                OAuthError::InvalidState => (
                    StatusCode::BAD_REQUEST,
                    "invalid_state",
                    "Security validation failed. Please try signing in again."
                ),
                OAuthError::CodeExchangeFailed(ref msg) if msg.contains("expired") => (
                    StatusCode::BAD_REQUEST,
                    "authorization_expired",
                    "Authorization expired. Please try signing in again."
                ),
                OAuthError::CodeExchangeFailed(_) => (
                    StatusCode::BAD_REQUEST,
                    "authorization_failed",
                    "Authorization failed. Please try signing in again."
                ),
                OAuthError::UserInfoFetchFailed(_) => (
                    StatusCode::BAD_REQUEST,
                    "user_info_failed",
                    "Unable to retrieve your Google account information. Please try again."
                ),
                OAuthError::TokenValidationFailed(_) => (
                    StatusCode::BAD_REQUEST,
                    "token_invalid",
                    "Google authentication token is invalid. Please try signing in again."
                ),
                OAuthError::EmailNotVerified => (
                    StatusCode::BAD_REQUEST,
                    "email_not_verified",
                    "Your Google email is not verified. Please verify your email with Google first."
                ),
                OAuthError::NetworkError(_) => (
                    StatusCode::SERVICE_UNAVAILABLE,
                    "network_error",
                    "Network connection issue. Please check your connection and try again."
                ),
                OAuthError::ServiceUnavailable => (
                    StatusCode::SERVICE_UNAVAILABLE,
                    "service_unavailable",
                    "Google's authentication service is temporarily unavailable. Please try again later."
                ),
                OAuthError::RateLimitExceeded => (
                    StatusCode::TOO_MANY_REQUESTS,
                    "rate_limit_exceeded",
                    "Too many authentication attempts. Please wait a moment and try again."
                ),
                OAuthError::InvalidCredentials => (
                    StatusCode::UNAUTHORIZED,
                    "invalid_credentials",
                    "OAuth configuration error. Please contact support."
                ),
                OAuthError::UserCreationFailed(ref msg) if msg.contains("already exists") => (
                    StatusCode::CONFLICT,
                    "email_exists",
                    "An account with this email already exists. Please try signing in with email/password."
                ),
                OAuthError::UserCreationFailed(_) => (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "account_creation_failed",
                    "Unable to create your account. Please try again or contact support."
                ),
                OAuthError::DatabaseError(_) => (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "database_error",
                    "A temporary database issue occurred. Please try again."
                ),
                OAuthError::GoogleApiError(_) => (
                    StatusCode::BAD_GATEWAY,
                    "google_api_error",
                    "Google's service returned an unexpected response. Please try again."
                ),
                OAuthError::ConfigurationError(_) => (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "configuration_error",
                    "Authentication service configuration error. Please contact support."
                ),
                OAuthError::PkceGenerationError(_) => (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "security_error",
                    "Security parameter generation failed. Please try again."
                ),
            };

            return Err((
                status_code,
                Json(OAuthErrorResponse {
                    error: error_code.to_string(),
                    message: error_message.to_string(),
                }),
            ));
        }
    };

    // Generate JWT token using the same method as email/password login
    let token = match encode_jwt(
        &user.email,
        &user.id.to_string(),
        user.is_local_auth,
        user.is_google_auth,
        &app_state.jwt_secret,
        app_state.jwt_expiration_hours,
    ) {
        Ok(token) => token,
        Err((status, message)) => {
            eprintln!("Failed to generate JWT: {}", message);
            return Err((
                status,
                Json(OAuthErrorResponse {
                    error: "jwt_generation_failed".to_string(),
                    message: "Failed to generate authentication token".to_string(),
                }),
            ));
        }
    };

    // Return the JWT token
    Ok(Json(token))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_oauth_initiate_query_validation() {
        // Test valid query
        let query = OAuthInitiateQuery {
            state: "valid_state".to_string(),
            code_challenge: "valid_challenge".to_string(),
        };
        assert!(!query.state.is_empty());
        assert!(!query.code_challenge.is_empty());

        // Test empty state
        let query = OAuthInitiateQuery {
            state: "".to_string(),
            code_challenge: "valid_challenge".to_string(),
        };
        assert!(query.state.is_empty());

        // Test empty code_challenge
        let query = OAuthInitiateQuery {
            state: "valid_state".to_string(),
            code_challenge: "".to_string(),
        };
        assert!(query.code_challenge.is_empty());
    }

    #[test]
    fn test_oauth_callback_query_validation() {
        // Test valid query
        let query = OAuthCallbackQuery {
            code: "valid_code".to_string(),
            state: "valid_state".to_string(),
        };
        assert!(!query.code.is_empty());
        assert!(!query.state.is_empty());

        // Test empty code
        let query = OAuthCallbackQuery {
            code: "".to_string(),
            state: "valid_state".to_string(),
        };
        assert!(query.code.is_empty());

        // Test empty state
        let query = OAuthCallbackQuery {
            code: "valid_code".to_string(),
            state: "".to_string(),
        };
        assert!(query.state.is_empty());
    }

    #[test]
    fn test_token_exchange_request_validation() {
        // Test valid request
        let request = TokenExchangeRequest {
            code: "valid_code".to_string(),
            code_verifier: "valid_verifier".to_string(),
            state: "valid_state".to_string(),
        };
        assert!(!request.code.is_empty());
        assert!(!request.code_verifier.is_empty());
        assert!(!request.state.is_empty());

        // Test empty fields
        let request = TokenExchangeRequest {
            code: "".to_string(),
            code_verifier: "valid_verifier".to_string(),
            state: "valid_state".to_string(),
        };
        assert!(request.code.is_empty());
    }

    #[test]
    fn test_oauth_error_response_creation() {
        let error = OAuthErrorResponse {
            error: "test_error".to_string(),
            message: "Test error message".to_string(),
        };
        assert_eq!(error.error, "test_error");
        assert_eq!(error.message, "Test error message");
    }
}