package io.riskplatform.common;

/** Invalid parameter; the message is in German and is returned unchanged as HTTP 400. */
public class ValidationException extends IllegalArgumentException {
    public ValidationException(String message) {
        super(message);
    }
}
