use std::env;
use super::models::GoogleOAuthConfig;

/// Validate Google OAuth configuration with detailed error messages
pub(super)  fn validate_GoogleOAuthConfig() -> GoogleOAuthConfig{
    let mut errors = Vec::new();

    // Check required OAuth variables
    let client_id = match env::var("GOOGLE_CLIENT_ID") {
        Ok(client_id) if !client_id.is_empty() => {
            if client_id.ends_with(".apps.googleusercontent.com") && client_id.len() > 50 {
                Some(client_id)
            } else {
                errors.push("GOOGLE_CLIENT_ID format appears invalid (should end with .apps.googleusercontent.com)".to_string());
                None
            }
        }
        Ok(_) => {
            errors.push("GOOGLE_CLIENT_ID is empty".to_string());
            None
        },
        Err(_) => {
            errors.push("GOOGLE_CLIENT_ID is not set".to_string());
            None
        }
    };

    let client_secret = match env::var("GOOGLE_CLIENT_SECRET") {
        Ok(client_secret) if !client_secret.is_empty() => {
            if client_secret.starts_with("GOCSPX-") && client_secret.len() > 20 {
                Some(client_secret)
            } else {
                errors.push("GOOGLE_CLIENT_SECRET appears too short (should be at least 20 characters)".to_string());
                None
            }
        }
        Ok(_) => {
            errors.push("GOOGLE_CLIENT_SECRET is empty".to_string());
            None
        },
        Err(_) => {
            errors.push("GOOGLE_CLIENT_SECRET is not set".to_string());
            None
        }
    };

    let redirect_uri = match env::var("GOOGLE_REDIRECT_URI") {
        Ok(val) if !val.is_empty() => {
            if val.starts_with("http://") || val.starts_with("https://") {
                Some(val)
            } else {
                errors.push("GOOGLE_REDIRECT_URI format appears invalid (should be a valid HTTP/HTTPS URL)".to_string());
                None
            }
        },
        Ok(_) => {
            errors.push("GOOGLE_REDIRECT_URI is empty".to_string());
            None
        },
        Err(_) => {
            errors.push("GOOGLE_REDIRECT_URI is not set".to_string());
            None
        }
    };

    // Check if all required variables are present
    match (client_id, client_secret, redirect_uri) {
        (Some(client_id), Some(client_secret), Some(redirect_uri)) =>
            GoogleOAuthConfig {
                client_id,
                client_secret,
                redirect_uri,
                auth_url: "https://accounts.google.com/o/oauth2/v2/auth".to_string(), // TODO: eliminate hardcoded links
                token_url: "https://oauth2.googleapis.com/token".to_string(),
                userinfo_url: "https://www.googleapis.com/oauth2/v2/userinfo".to_string(),
                jwks_url: "https://www.googleapis.com/oauth2/v3/certs".to_string(),
            },
        _ => {
            println!("❌ Google OAuth2.0 configuration validation failed:\n\n{}", errors.join("\n"));
            std::process::exit(1);
        }
    }
}