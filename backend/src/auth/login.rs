use crate::auth::jwt::encode_jwt;
use crate::db::get_user;
use crate::models::AppState;
use axum::{
    extract::{Json, State},
    http::StatusCode,
};
use bcrypt::verify;
use serde::Deserialize;

#[derive(Deserialize)]
pub struct UserCredentials {
    pub email: String,
    pub password: String,
}

pub async fn login_endpoint(
    State(app_state): State<AppState>,
    Json(user_data): Json<UserCredentials>,
) -> Result<Json<String>, (StatusCode, &'static str)> {
    // 1. Retrieve user from the database
    let user = match get_user(&app_state.db_conn_pool, &user_data.email).await {
        Ok(Some(user)) => user,
        Ok(None) => return Err((StatusCode::UNAUTHORIZED, "User Not Found in DB")),
        Err(_) => return Err((StatusCode::INTERNAL_SERVER_ERROR, "Database error")),
    };

    // 2. Check if user has local auth enabled and password set
    if !user.is_local_auth {
        // User account exists but was created with Google OAuth only
        if user.is_google_auth {
            return Err((StatusCode::UNAUTHORIZED, "This email is associated with a Google account. Please use the 'Sign in with Google' button to continue."));
        } else {
            return Err((StatusCode::UNAUTHORIZED, "This account cannot use email/password login"));
        }
    }

    // 3. Check if user has a password hash and compare it
    match &user.password_hash {
        Some(password_hash) => {
            if !verify(&user_data.password, password_hash).map_err(|_| {
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Error in Comparing Passwords with its Hash",
                )
            })? {
                return Err((StatusCode::UNAUTHORIZED, "Password is Incorrect"));
            }
        }
        None => {
            // This shouldn't happen if is_local_auth is true, but handle it gracefully
            return Err((StatusCode::INTERNAL_SERVER_ERROR, "Account configuration error"));
        }
    }

    // 4. Generate JWT
    let token = encode_jwt(
        &user.email,
        &user.id.to_string(),
        user.is_local_auth,
        user.is_google_auth,
        &app_state.jwt_secret,
        app_state.jwt_expiration_hours,
    )?;

    // 5. Return the token
    Ok(Json(token))
}
