use std::env;
use super::models::SMTPConfig;


pub(super) fn validate_SMTPConfig() -> SMTPConfig {
    let mut errors = Vec::new();

     let smtp_server = match env::var("SMTP_SERVER") {
            Ok(smtp_server) if !smtp_server.is_empty() => {
                Some(smtp_server)
            }
            Ok(_) => {
                errors.push("SMTP_SERVER is empty".to_string());
                None
            },
            Err(_) => {
                errors.push("SMTP_SERVER is not set".to_string());
                None
            }
     };

     let smtp_username = match env::var("SMTP_USERNAME") {
            Ok(smtp_username) if !smtp_username.is_empty() => {
                if smtp_username.contains("@") {
                    Some(smtp_username)
                }else{
                    errors.push("SMTP_USERNAME format appears invalid (should contain '@')".to_string());
                    None
                }
            }
            Ok(_) => {
                errors.push("SMTP_USERNAME is empty".to_string());
                None
            },
            Err(_) => {
                errors.push("SMTP_USERNAME is not set".to_string());
                None
            }
     };

         let smtp_password = match env::var("SMTP_PASSWORD") {
            Ok(smtp_username) if !smtp_username.is_empty() => {
                    Some(smtp_username)
            }
            Ok(_) => {
                errors.push("SMTP_PASSWORD is empty".to_string());
                None
            },
            Err(_) => {
                errors.push("SMTP_PASSWORD is not set".to_string());
                None
            }
     };


    // Check if all required variables are present
    match (smtp_server, smtp_username ,smtp_password){
       (Some(smtp_server), Some(smtp_username), Some(smtp_password)) =>
           SMTPConfig{
            smtp_server,
            smtp_username,
                smtp_password
     },
        _ => {
            println!("❌ SMTP configuration validation failed:\n\n{}", errors.join("\n"));
            std::process::exit(1);
        }
       }
    }