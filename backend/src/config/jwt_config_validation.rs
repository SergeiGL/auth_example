use std::env;
use super::models::JWTConfig;

pub(super) fn validate_JWTConfig() -> JWTConfig {
    let mut errors = Vec::new();

     let jwt_secret = match env::var("JWT_SECRET") {
            Ok(jwt_secret) if !jwt_secret.is_empty() => {
                if jwt_secret.len() > 5 {
                    Some(jwt_secret)
                }else{
                    errors.push("JWT_SECRET format appears invalid (should be at least 5 characters long)".to_string());
                    None
                }
            }
            Ok(_) => {
                errors.push("JWT_SECRET is empty".to_string());
                None
            },
            Err(_) => {
                errors.push("JWT_SECRET is not set".to_string());
                None
            }
     };

         let jwt_expiration_hours = match env::var("JWT_EXPIRATION_HOURS") {
            Ok(jwt_expiration_hours) if !jwt_expiration_hours.is_empty() => {
                match jwt_expiration_hours.parse::<u32>(){
                    Ok(jwt_expiration_hours) => Some(jwt_expiration_hours),
                    Err(_) => {
                        errors.push("JWT_EXPIRATION_HOURS format appears invalid (should be an integer > 0)".to_string());
                        None
                    }
                }
            }
            Ok(_) => {
                errors.push("JWT_EXPIRATION_HOURS is empty".to_string());
                None
            },
            Err(_) => {
                errors.push("JWT_EXPIRATION_HOURS is not set".to_string());
                None
            }
     };

    // Check if all required variables are present
    match (jwt_secret, jwt_expiration_hours){
       (Some(jwt_secret), Some(jwt_expiration_hours)) =>
           JWTConfig{
            jwt_secret,
            jwt_expiration_hours
     },
        _ => {
            println!("❌ JWT configuration validation failed:\n\n{}", errors.join("\n"));
            std::process::exit(1);
        }
    }
    }