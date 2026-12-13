package io.riskplatform.common;

/**
 * Uniform error response of the API: {@code {"error": "<German message>"}}.
 *
 * @param error human-readable error message in German (never a stack trace)
 */
public record ApiError(String error) {}
