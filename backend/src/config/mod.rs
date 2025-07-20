use google_oauth_config_validation::{validate_GoogleOAuthConfig};
use db_config_validation::{ validate_DatabaseConfig};
use jwt_config_validation::{ validate_JWTConfig};
use server_config_validation::{ validate_ServerConfig};
use smtp_config_validation::{validate_SMTPConfig};
use models::ConfigFile;

pub mod google_oauth_config_validation;
mod db_config_validation;
mod jwt_config_validation;
mod server_config_validation;
mod smtp_config_validation;
pub mod models;


pub fn validate_config_file() -> ConfigFile{
    ConfigFile{
        ServerConfig: validate_ServerConfig(),
        JWTConfig: validate_JWTConfig(),
        DatabaseConfig: validate_DatabaseConfig(),
        SMTPConfig: validate_SMTPConfig(),
        GoogleOAuthConfig: validate_GoogleOAuthConfig(),
    }
}