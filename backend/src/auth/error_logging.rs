use std::collections::HashMap;
use chrono::Utc;
use serde_json::json;

/// Secure error logging utility for OAuth operations
/// Ensures sensitive information is not logged while providing useful debugging information
pub struct SecureLogger;

impl SecureLogger {
    /// Log OAuth error with context but without sensitive data
    pub fn log_oauth_error(
        operation: &str,
        error_type: &str,
        error_message: &str,
        user_context: Option<&str>,
        additional_context: Option<HashMap<String, String>>,
    ) {
        let timestamp = Utc::now();
        let sanitized_context = user_context.map(|ctx| Self::sanitize_user_context(ctx));
        
        let log_entry = json!({
            "timestamp": timestamp.to_rfc3339(),
            "level": "ERROR",
            "category": "oauth",
            "operation": operation,
            "error_type": error_type,
            "error_message": Self::sanitize_error_message(error_message),
            "user_context": sanitized_context,
            "additional_context": additional_context.unwrap_or_default(),
            "request_id": Self::generate_request_id()
        });

        eprintln!("{}", log_entry);
    }

    /// Log OAuth warning with context
    pub fn log_oauth_warning(
        operation: &str,
        warning_message: &str,
        user_context: Option<&str>,
    ) {
        let timestamp = Utc::now();
        let sanitized_context = user_context.map(|ctx| Self::sanitize_user_context(ctx));
        
        let log_entry = json!({
            "timestamp": timestamp.to_rfc3339(),
            "level": "WARN",
            "category": "oauth",
            "operation": operation,
            "warning_message": Self::sanitize_error_message(warning_message),
            "user_context": sanitized_context,
            "request_id": Self::generate_request_id()
        });

        eprintln!("{}", log_entry);
    }

    /// Log OAuth info with context
    pub fn log_oauth_info(
        operation: &str,
        info_message: &str,
        user_context: Option<&str>,
    ) {
        let timestamp = Utc::now();
        let sanitized_context = user_context.map(|ctx| Self::sanitize_user_context(ctx));
        
        let log_entry = json!({
            "timestamp": timestamp.to_rfc3339(),
            "level": "INFO",
            "category": "oauth",
            "operation": operation,
            "info_message": info_message,
            "user_context": sanitized_context,
            "request_id": Self::generate_request_id()
        });

        println!("{}", log_entry);
    }

    /// Sanitize user context to remove sensitive information
    fn sanitize_user_context(context: &str) -> String {
        // If it looks like an email, mask the local part
        if context.contains('@') {
            let parts: Vec<&str> = context.split('@').collect();
            if parts.len() == 2 {
                let local_part = parts[0];
                let domain_part = parts[1];
                
                if local_part.len() > 2 {
                    format!("{}***@{}", &local_part[..2], domain_part)
                } else {
                    format!("***@{}", domain_part)
                }
            } else {
                "***@***".to_string()
            }
        } else {
            // For other contexts, just show first few characters
            if context.len() > 4 {
                format!("{}***", &context[..4])
            } else {
                "***".to_string()
            }
        }
    }

    /// Sanitize error messages to remove sensitive information
    fn sanitize_error_message(message: &str) -> String {
        let mut sanitized = message.to_string();
        
        // Remove potential tokens, secrets, or other sensitive data
        let sensitive_patterns = [
            r"access_token[=:]\s*[^\s&]+",
            r"client_secret[=:]\s*[^\s&]+",
            r"refresh_token[=:]\s*[^\s&]+",
            r"id_token[=:]\s*[^\s&]+",
            r"code[=:]\s*[^\s&]+",
            r"Bearer\s+[^\s]+",
            r"password[=:]\s*[^\s&]+",
        ];

        for pattern in &sensitive_patterns {
            if let Ok(regex) = regex::Regex::new(pattern) {
                sanitized = regex.replace_all(&sanitized, |caps: &regex::Captures| {
                    let full_match = caps.get(0).unwrap().as_str();
                    if let Some(eq_pos) = full_match.find('=') {
                        format!("{}=***", &full_match[..eq_pos])
                    } else if let Some(colon_pos) = full_match.find(':') {
                        format!("{}:***", &full_match[..colon_pos])
                    } else {
                        "***".to_string()
                    }
                }).to_string();
            }
        }

        sanitized
    }

    /// Generate a simple request ID for correlation
    fn generate_request_id() -> String {
        use std::time::{SystemTime, UNIX_EPOCH};
        use std::sync::atomic::{AtomicU64, Ordering};
        
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis();
        let counter = COUNTER.fetch_add(1, Ordering::SeqCst);
        format!("oauth_{}_{}", timestamp, counter)
    }

    /// Create error context map for additional logging information
    pub fn create_error_context(
        http_status: Option<u16>,
        retry_attempt: Option<u32>,
        operation_duration_ms: Option<u64>,
    ) -> HashMap<String, String> {
        let mut context = HashMap::new();
        
        if let Some(status) = http_status {
            context.insert("http_status".to_string(), status.to_string());
        }
        
        if let Some(attempt) = retry_attempt {
            context.insert("retry_attempt".to_string(), attempt.to_string());
        }
        
        if let Some(duration) = operation_duration_ms {
            context.insert("operation_duration_ms".to_string(), duration.to_string());
        }
        
        context
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sanitize_user_context_email() {
        let email = "user@example.com";
        let sanitized = SecureLogger::sanitize_user_context(email);
        assert_eq!(sanitized, "us***@example.com");
    }

    #[test]
    fn test_sanitize_user_context_short_email() {
        let email = "a@example.com";
        let sanitized = SecureLogger::sanitize_user_context(email);
        assert_eq!(sanitized, "***@example.com");
    }

    #[test]
    fn test_sanitize_user_context_non_email() {
        let context = "user123456";
        let sanitized = SecureLogger::sanitize_user_context(context);
        assert_eq!(sanitized, "user***");
    }

    #[test]
    fn test_sanitize_error_message_access_token() {
        let message = "Failed with access_token=abc123def456";
        let sanitized = SecureLogger::sanitize_error_message(message);
        assert!(sanitized.contains("access_token=***"));
        assert!(!sanitized.contains("abc123def456"));
    }

    #[test]
    fn test_sanitize_error_message_bearer_token() {
        let message = "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9";
        let sanitized = SecureLogger::sanitize_error_message(message);
        assert!(sanitized.contains("***"));
        assert!(!sanitized.contains("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"));
    }

    #[test]
    fn test_create_error_context() {
        let context = SecureLogger::create_error_context(
            Some(400),
            Some(2),
            Some(1500),
        );
        
        assert_eq!(context.get("http_status"), Some(&"400".to_string()));
        assert_eq!(context.get("retry_attempt"), Some(&"2".to_string()));
        assert_eq!(context.get("operation_duration_ms"), Some(&"1500".to_string()));
    }

    #[test]
    fn test_generate_request_id() {
        let id1 = SecureLogger::generate_request_id();
        let id2 = SecureLogger::generate_request_id();
        
        assert!(id1.starts_with("oauth_"));
        assert!(id2.starts_with("oauth_"));
        assert_ne!(id1, id2); // Should be different due to timestamp
    }
}