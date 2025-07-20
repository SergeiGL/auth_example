use std::env;
use super::models::ServerConfig;


pub(super) fn validate_ServerConfig() -> ServerConfig {
    let mut errors = Vec::new();

     let ip_to_listen = match env::var("IP_TO_LISTEN") {
            Ok(ip_to_listen) if !ip_to_listen.is_empty() => {
                if ip_to_listen.contains(":") && ip_to_listen.contains(".") && ip_to_listen.len() > 8 {
                    Some(ip_to_listen)
                }else{
                    errors.push("IP_TO_LISTEN format appears invalid (should be in format IP_ADDRESS:PORT)".to_string());
                    None
                }
            }
            Ok(_) => {
                errors.push("IP_TO_LISTEN is empty".to_string());
                None
            },
            Err(_) => {
                errors.push("IP_TO_LISTEN is not set".to_string());
                None
            }
     };

         let public_frontend_url = match env::var("PUBLIC_FRONTEND_URL") {
             Ok(public_frontend_url) if !public_frontend_url.is_empty() => {
                 if (public_frontend_url.starts_with("http://") || public_frontend_url.starts_with("https://")) && public_frontend_url.contains(":") {
                     Some(public_frontend_url)
                 } else {
                     errors.push("PUBLIC_FRONTEND_URL format appears invalid (should be in format http(s)://IP_ADDRESS:PORT)".to_string());
                     None
                 }
             }
             Ok(_) => {
                 errors.push("PUBLIC_FRONTEND_URL is empty".to_string());
                 None
             },
             Err(_) => {
                 errors.push("PUBLIC_FRONTEND_URL is not set".to_string());
                 None
             }
         };

    // Check if all required variables are present
    match (ip_to_listen, public_frontend_url){
       (Some(ip_to_listen), Some(public_frontend_url)) =>
            ServerConfig{
            ip_to_listen,
            public_frontend_url,
     },
        _ => {
            println!("❌ Server configuration validation failed:\n\n{}", errors.join("\n"));
            std::process::exit(1);
        }
       }
    }