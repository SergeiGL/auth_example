use std::env;
use super::models::DatabaseConfig;

pub(super) fn validate_DatabaseConfig() -> DatabaseConfig {
    let mut errors = Vec::new();

     let db_url = match env::var("DATABASE_URL") {
            Ok(db_url) if !db_url.is_empty() => {
                if db_url.starts_with("postgres://") && db_url.len() > 20 {
                    Some(db_url)
                }else{
                    errors.push("DATABASE_URL format appears invalid (should start with postgres://)".to_string());
                    None
                }
            }
            Ok(_) => {
                errors.push("DATABASE_URL is empty".to_string());
                None
            },
            Err(_) => {
                errors.push("DATABASE_URL is not set".to_string());
                None
            }
     };

         let max_conn = match env::var("MAX_DATABASE_CONNECTIONS") {
            Ok(max_conn) if !max_conn.is_empty() => {
                match max_conn.parse::<u32>(){
                    Ok(max_conn) => Some(max_conn),
                    Err(_) => {
                        errors.push("MAX_DATABASE_CONNECTIONS format appears invalid (should be an integer > 0)".to_string());
                        None
                    }
                }
            }
            Ok(_) => {
                errors.push("MAX_DATABASE_CONNECTIONS is empty".to_string());
                None
            },
            Err(_) => {
                errors.push("MAX_DATABASE_CONNECTIONS is not set".to_string());
                None
            }
     };

    // Check if all required variables are present
    match (db_url, max_conn){
       (Some(db_url), Some(max_conn)) =>
           DatabaseConfig {
            db_url,
            max_conn
     },
        _ => {
            println!("❌ Database configuration validation failed:\n\n{}", errors.join("\n"));
            std::process::exit(1);
        }
    }
    }