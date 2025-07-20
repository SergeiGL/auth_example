use crate::auth::jwt::decode_jwt;
use crate::db;
use crate::models::{AppState, UserCreationResult, VerificationResponse};
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::Utc;
use lettre::message::header::ContentType;
use lettre::{
    transport::smtp::{
        authentication::Credentials,
        client::{Tls, TlsParameters},
        PoolConfig,
    }, AsyncSmtpTransport, AsyncTransport, Message,
    Tokio1Executor,
};
use std::time::Duration;
use crate::config::models::SMTPConfig;

#[derive(serde::Deserialize)]
pub struct VerifyEmailQuery {
    pub jwt_token: String,
}

pub async fn verify_email_endpoint(
    State(app_state): State<AppState>,
    Query(token): Query<VerifyEmailQuery>,
) -> Result<Json<VerificationResponse>, (StatusCode, Json<VerificationResponse>)> {
    let claims = match decode_jwt(token.jwt_token, &app_state.jwt_secret) {
        Ok(token_data) => token_data.claims,
        Err(_) => {
            return Err((
                StatusCode::UNAUTHORIZED,
                Json(VerificationResponse {
                    success: false,
                    message: "This verification link is invalid or has expired".to_string(),
                }),
            ));
        }
    };

    if claims.exp < Utc::now().timestamp() as usize {
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(VerificationResponse {
                success: false,
                message: "This verification link has expired".to_string(),
            }),
        ));
    }

    // Extract password hash from claims for email verification
    let password_hash = match claims.password_hash {
        Some(hash) => hash,
        None => {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(VerificationResponse {
                    success: false,
                    message: "Invalid verification token - missing password information".to_string(),
                }),
            ));
        }
    };

    match db::create_email_user(&app_state.db_conn_pool, &claims.email, password_hash).await {
        UserCreationResult::Success => Ok(Json(VerificationResponse {
            success: true,
            message: "Email verified successfully".to_string(),
        })),
        UserCreationResult::UserAlreadyExists => Err((
            StatusCode::CONFLICT,
            Json(VerificationResponse {
                success: false,
                message: "This email has already been verified".to_string(),
            }),
        )),
        UserCreationResult::DatabaseError => Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(VerificationResponse {
                success: false,
                message: "An error occurred during verification. Please try again".to_string(),
            }),
        )),
    }
}

#[derive(Clone)]
pub struct EmailService {
    smtp_transport: AsyncSmtpTransport<Tokio1Executor>,
    from_email: String,
}

impl EmailService {
    pub fn new(SMTPConfig: &SMTPConfig) -> Result<Self, String> {
        let creds = Credentials::new(SMTPConfig.smtp_username.clone(), SMTPConfig.smtp_password.clone());

        // Define TLS parameters for a secure connection on port 465.
        let tls_parameters = TlsParameters::new(SMTPConfig.smtp_server.clone()).map_err(|e| e.to_string())?;

        // Use port 587 for STARTTLS (explicit TLS).
        let mailer = AsyncSmtpTransport::<Tokio1Executor>::relay(&SMTPConfig.smtp_server)
            .map_err(|e| e.to_string())?
            .port(587) // Use port 587
            .tls(Tls::Required(tls_parameters)) // Use Tls::Required for STARTTLS
            .credentials(creds)
            .timeout(Some(Duration::from_secs(30)))
            .pool_config(PoolConfig::new().max_size(20).min_idle(2))
            .build();

        Ok(EmailService {
            smtp_transport: mailer,
            from_email: SMTPConfig.smtp_username.clone(), // TODO: distinguish from_email and smtp_username
        })
    }

    /// Generic method to send any email
    pub async fn send_email(
        &self,
        to_email: &str,
        subject: &str,
        body: &str,
    ) -> Result<(), String> {
        let from_addr = self
            .from_email
            .parse()
            .map_err(|e: lettre::address::AddressError| e.to_string())?;
        let to_addr = to_email
            .parse()
            .map_err(|e: lettre::address::AddressError| e.to_string())?;

        let email = Message::builder()
            .from(from_addr)
            .to(to_addr)
            .subject(subject)
            .header(ContentType::TEXT_HTML)
            .body(body.to_string())
            .map_err(|e| e.to_string())?;

        self.smtp_transport
            .send(email)
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Specialized method for sending verification emails
    pub async fn send_verification_email(
        &self,
        to_email: &str,
        public_front_url: &str,
        verification_token: &str,
    ) -> Result<(), String> {
        let verification_link = format!(
            "{}/verify-email?jwt_token={}",
            public_front_url, verification_token
        );

        let email_body = format!(
            r#"
            <html>
                <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                    <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
                        <h2 style="color: #2c3e50;">Welcome to Chess Site!</h2>

                        <p>Thank you for signing up! To complete your registration, please verify your email address by clicking the link below:</p>

                        <div style="margin: 30px 0; text-align: center;">
                            <a href="{}" style="background-color: #3498db; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; display: inline-block;">
                                Verify Email Address
                            </a>
                        </div>

                        <p>If you can't click the button above, copy and paste the following link into your browser:</p>
                        <p style="word-break: break-all; color: #7f8c8d;">{}</p>

                        <p>This verification link will expire in 24 hours.</p>

                        <p>If you didn't create an account with Chess Site, please ignore this email.</p>

                        <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">
                        <p style="color: #7f8c8d; font-size: 12px;">
                            Chess Site<br>
                            This is an automated email, please do not reply.
                        </p>
                    </div>
                </body>
            </html>
            "#,
            verification_link, verification_link
        );

        self.send_email(
            to_email,
            "Verify your email address - Sergei Site",
            &email_body,
        )
        .await
    }
}