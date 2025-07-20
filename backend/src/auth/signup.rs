use crate::auth::jwt::encode_jwt_with_password_hash;
use crate::auth::login::UserCredentials;
use crate::db::get_user;
use crate::models::AppState;
use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use bcrypt::{hash, DEFAULT_COST};
use uuid;

fn hash_password(password: &str) -> Result<String, (StatusCode, &'static str)> {
    let hash = hash(password, DEFAULT_COST).map_err(|_| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            "Error while hashing the password",
        )
    })?;
    Ok(hash)
}

#[axum::debug_handler]
pub async fn signup_endpoint(
    State(app_state): State<AppState>,
    Json(user_data): Json<UserCredentials>,
) -> Result<Json<String>, (StatusCode, &'static str)> {
    // 1. Check if user already exists
    match get_user(&app_state.db_conn_pool, &user_data.email).await {
        Ok(None) => {}
        Ok(Some(existing_user)) => {
            // Check if this is a Google OAuth account
            if existing_user.is_google_auth && !existing_user.is_local_auth {
                return Err((StatusCode::CONFLICT, "This email is already registered with Google. Please use the 'Sign in with Google' button to continue."));
            } else {
                return Err((StatusCode::CONFLICT, "User Already Exists"));
            }
        }
        Err(_) => return Err((StatusCode::INTERNAL_SERVER_ERROR, "Database error")),
    };

    // Hash the password
    let password_hash = hash_password(&user_data.password)?;

    // Generate a temporary user_id for verification token (will be replaced with actual UUID after verification)
    let temp_user_id = uuid::Uuid::new_v4().to_string();
    
    let verification_token = encode_jwt_with_password_hash(
        &user_data.email,
        &temp_user_id,
        true,  // is_local_auth = true for email signup
        false, // is_google_auth = false for email signup
        Some(password_hash.clone()),
        &app_state.jwt_secret,
        app_state.jwt_expiration_hours,
    )?;

    // Send verification email using the pooled email service
    let email_result = app_state
        .email_service
        .send_verification_email(&user_data.email, &app_state.public_frontend_url, &verification_token)
        .await;

    match email_result {
        Ok(()) => Ok(Json(
            "Please check your email to verify your account.".to_string(),
        )),
        Err(_) => Err((StatusCode::INTERNAL_SERVER_ERROR, "Failed to send Email")),
    }
}
