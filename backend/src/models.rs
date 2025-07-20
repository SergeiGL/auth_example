use crate::config::models::GoogleOAuthConfig;
use crate::auth::verify_email::EmailService;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;

#[derive(Clone)]
pub struct AppState {
    pub db_conn_pool: PgPool,
    pub email_service: EmailService,
    pub jwt_secret: String,
    pub jwt_expiration_hours: i64,
    pub public_frontend_url: String,
    pub google_oauth_config: GoogleOAuthConfig,
}

#[derive(Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct User {
    pub id: sqlx::types::Uuid,
    pub email: String,
    pub password_hash: Option<String>,  // Made optional for OAuth-only users
    pub google_id: Option<String>,      // Store Google user ID
    pub name: Option<String>,           // Store user's name
    pub is_local_auth: bool,            // Whether user can use local/email authentication
    pub is_google_auth: bool,           // Whether user can use Google OAuth authentication
    pub created_at: Option<DateTime<Utc>>,
}

#[derive(Debug)]
pub enum UserCreationResult {
    Success,
    UserAlreadyExists,
    DatabaseError,
}

#[derive(Serialize)]
pub struct VerificationResponse {
    pub success: bool,
    pub message: String,
}
