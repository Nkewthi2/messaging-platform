package com.backend.messaging.model;

public enum AuditAction {
    LOGIN_SUCCESS,
    LOGIN_FAILED,
    REGISTER_SUCCESS,
    REGISTER_FAILED,
    PASSWORD_CHANGED,
    PASSWORD_CHANGE_FAILED,
    TOKEN_REVOKED
}
