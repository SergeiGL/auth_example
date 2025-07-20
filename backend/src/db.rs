use crate::models::{User, UserCreationResult};
use sqlx::postgres::{PgPool, PgPoolOptions};
use crate::config::models::DatabaseConfig;

pub async fn new(DatabaseConfig: &DatabaseConfig) -> Result<PgPool, sqlx::Error> {
    let conn_pool = match PgPoolOptions::new()
        .max_connections(DatabaseConfig.max_conn)
        .connect(&DatabaseConfig.db_url)
        .await
    {
        Ok(conn_pool) => conn_pool,
        Err(err) => {
            eprintln!("Error connecting [creating PgPool] to the database {}:\n{err}", DatabaseConfig.db_url);
            std::process::exit(1);
        }
    };

    sqlx::migrate!("./migrations").run(&conn_pool).await?;

    Ok(conn_pool)
}

pub async fn create_user(
    conn_pool: &PgPool,
    email: &str,
    password_hash: Option<String>,
    google_id: Option<String>,
    name: Option<String>,
    is_local_auth: bool,
    is_google_auth: bool,
) -> UserCreationResult {
    // First check if user already exists
    match sqlx::query!("SELECT id FROM users WHERE email = $1", email)
        .fetch_optional(conn_pool)
        .await
    {
        Ok(Some(_)) => return UserCreationResult::UserAlreadyExists,
        Ok(None) => {
            // User doesn't exist, proceed with insertion
            match sqlx::query!(
                "INSERT INTO users (email, password_hash, google_id, name, is_local_auth, is_google_auth) VALUES ($1, $2, $3, $4, $5, $6)",
                email,
                password_hash,
                google_id,
                name,
                is_local_auth,
                is_google_auth,
            )
            .execute(conn_pool)
            .await
            {
                Ok(_) => UserCreationResult::Success,
                Err(_) => UserCreationResult::DatabaseError,
            }
        }
        Err(_) => UserCreationResult::DatabaseError,
    }
}

// Keep the old function for backward compatibility with existing email/password flow
pub async fn create_email_user(
    conn_pool: &PgPool,
    email: &str,
    password_hash: String,
) -> UserCreationResult {
    create_user(
        conn_pool,
        email,
        Some(password_hash),
        None,
        None,
        true,  // is_local_auth = true
        false, // is_google_auth = false
    ).await
}

pub async fn get_user(conn_pool: &PgPool, email: &str) -> Result<Option<User>, sqlx::Error> {
    sqlx::query_as!(User, "SELECT * FROM users WHERE email = $1", email)
        .fetch_optional(conn_pool)
        .await
}
