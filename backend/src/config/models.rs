pub struct ConfigFile{
    pub ServerConfig: ServerConfig,
    pub JWTConfig: JWTConfig,
    pub DatabaseConfig: DatabaseConfig,
    pub SMTPConfig: SMTPConfig,
    pub GoogleOAuthConfig: GoogleOAuthConfig,
}

pub struct ServerConfig{
    pub ip_to_listen: String,
    pub public_frontend_url: String,
}


pub struct JWTConfig{
    pub jwt_secret: String,
    pub jwt_expiration_hours: u32,
}


pub struct DatabaseConfig{
    pub db_url: String,
    pub max_conn: u32,
}


pub struct SMTPConfig{
    pub smtp_server: String,
    pub smtp_username: String,
    pub smtp_password: String,
}

#[derive(Clone, Debug)]
pub struct GoogleOAuthConfig {
    pub client_id: String,
    pub client_secret: String,
    pub redirect_uri: String,
    pub auth_url: String,
    pub token_url: String,
    pub userinfo_url: String,
    pub jwks_url: String,
}


