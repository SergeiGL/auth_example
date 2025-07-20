use crate::models::AppState;
use axum::{
    extract::{Request, State},
    http::{header, StatusCode},
    middleware::Next,
    response::{IntoResponse, Redirect, Response},
};
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, TokenData, Validation};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug)]
pub struct Claims {
    pub exp: usize,
    pub email: String,
    pub user_id: String,        // Use UUID instead of password_hash
    pub is_local_auth: bool,    // Whether user can use local/email authentication
    pub is_google_auth: bool,   // Whether user can use Google OAuth authentication
    #[serde(skip_serializing_if = "Option::is_none")]
    pub password_hash: Option<String>, // Optional field for email verification flow
}

pub fn encode_jwt(
    email: &str,
    user_id: &str,
    is_local_auth: bool,
    is_google_auth: bool,
    jwt_secret: &str,
    jwt_expiration_hours: i64,
) -> Result<String, (StatusCode, &'static str)> {
    encode_jwt_with_password_hash(email, user_id, is_local_auth, is_google_auth, None, jwt_secret, jwt_expiration_hours)
}

pub fn encode_jwt_with_password_hash(
    email: &str,
    user_id: &str,
    is_local_auth: bool,
    is_google_auth: bool,
    password_hash: Option<String>,
    jwt_secret: &str,
    jwt_expiration_hours: i64,
) -> Result<String, (StatusCode, &'static str)> {
    let exp = (Utc::now() + Duration::hours(jwt_expiration_hours)).timestamp() as usize;

    let claim = Claims {
        exp,
        email: email.to_owned(),
        user_id: user_id.to_owned(),
        is_local_auth,
        is_google_auth,
        password_hash,
    };

    encode(
        &Header::default(),
        &claim,
        &EncodingKey::from_secret(jwt_secret.as_ref()),
    )
    .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "Failed to Encode JWT"))
}

pub fn decode_jwt(
    jwt: String,
    jwt_secret: &str,
) -> Result<TokenData<Claims>, (StatusCode, &'static str)> {
    decode::<Claims>(
        &jwt,
        &DecodingKey::from_secret(jwt_secret.as_ref()),
        &Validation::default(),
    )
    .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "Failed to Decode JWT"))
}

/// Axum middleware to verify JWT.
/// If the token is valid, it proceeds to the requested endpoint.
/// If the token is missing, invalid, or expired, it redirects to `/login`.
pub async fn verify_token_endpoint(
    State(app_state): State<AppState>,
    req: Request,
    next: Next,
) -> Result<Response, StatusCode> {
    // 1. Extract the token from the `Authorization` header.
    let token = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|auth_header| auth_header.to_str().ok())
        .and_then(|auth_value| {
            // Ensure the header value starts with "Bearer " and extract the token part.
            auth_value.strip_prefix("Bearer ")
        });

    // 2. If no token is present, redirect to login.
    let token = match token {
        Some(t) => t,
        None => return Ok(Redirect::to("/login").into_response()),
    };

    // 3. Decode the token. If it fails (expired, invalid signature), redirect to login.
    // The `decode_jwt` function you provided already checks for expiration.
    match decode_jwt(token.to_string(), &app_state.jwt_secret) {
        Ok(_token_data) => {
            // 4. Proceed to the next middleware or the final handler.
            Ok(next.run(req).await)
        }
        Err(_) => {
            // Any decoding error results in a redirect.
            Ok(Redirect::to("/login").into_response())
        }
    }
}
