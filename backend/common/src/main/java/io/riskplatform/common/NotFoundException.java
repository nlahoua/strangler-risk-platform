package io.riskplatform.common;

/** Unknown business entity (e.g. construction site, principal); returned as HTTP 404. */
public class NotFoundException extends RuntimeException {
    public NotFoundException(String message) {
        super(message);
    }
}
