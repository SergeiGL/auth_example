#![allow(non_snake_case)]

use crate::auth::verify_email::EmailService;
use crate::models::AppState;
use axum::{
    Router,
    routing::{get, post},
};
use dotenv::dotenv;
use tower_http::cors::{Any, CorsLayer};

mod auth;
mod config;
mod db;
mod models;

#[tokio::main]
async fn main() {
    println!("🚀 Backend is starting...");

    dotenv().ok();

    let ConfigFile = config::validate_config_file();

    let db_conn_pool = db::new(&ConfigFile.DatabaseConfig)
        .await
        .expect("Failed to create DB Pool");
    let email_service =
        EmailService::new(&ConfigFile.SMTPConfig).expect("Failed to initialize EmailService");

    let app_state = AppState {
        db_conn_pool,
        email_service,
        jwt_secret: ConfigFile.JWTConfig.jwt_secret.clone(),
        jwt_expiration_hours: ConfigFile.JWTConfig.jwt_expiration_hours as i64,
        public_frontend_url: ConfigFile.ServerConfig.public_frontend_url.clone(),
        google_oauth_config: ConfigFile.GoogleOAuthConfig.clone(),
    };

    let listener = tokio::net::TcpListener::bind(ConfigFile.ServerConfig.ip_to_listen.clone())
        .await
        .expect("Unable to connect to connect to the server");

    println!("Listening on {}", listener.local_addr().unwrap());

    let mut routes = Router::new()
        .route("/signup", post(auth::signup::signup_endpoint)) // Init in DB + Send verification email
        .route(
            "/verify-email",
            get(auth::verify_email::verify_email_endpoint),
        ) // verify email
        .route("/login", post(auth::login::login_endpoint)) // get JWT token (only for verified users)
        .route(
            "/profile",
            get(axum::Json(())).layer(axum::middleware::from_fn_with_state(
                app_state.clone(),
                auth::jwt::verify_token_endpoint,
            )),
        )
        .route(
            "/auth/google",
            get(auth::oauth_endpoints::initiate_google_oauth),
        ) // Initiate Google OAuth flow
        .route(
            "/auth/google/callback",
            get(auth::oauth_endpoints::handle_google_oauth_callback),
        ) // Handle OAuth callback
        .route(
            "/auth/google/token",
            post(auth::oauth_endpoints::exchange_google_code_for_jwt),
        ); // Exchange code for JWT

    let routes = routes
        .layer(
            CorsLayer::new()
                .allow_origin(Any)
                .allow_methods(Any)
                .allow_headers(Any),
        )
        .with_state(app_state);

    axum::serve(listener, routes)
        .await
        .expect("Error serving application");
}
