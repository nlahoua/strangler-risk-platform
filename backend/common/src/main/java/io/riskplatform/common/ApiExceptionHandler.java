package io.riskplatform.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import io.riskplatform.platform.ProductCatalog;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponse;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * Central error handling: every error response has the form {@code {"error": "<German message>"}}.
 * 400 for invalid parameters, 404 for unknown entities or paths. Stack traces and internal
 * messages are never exposed.
 */
@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger LOG = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiError> invalidArgument(IllegalArgumentException ex) {
        String message = ex instanceof ValidationException ? ex.getMessage() : "Ungültige Anfrage.";
        return error(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ApiError> missingParameter(MissingServletRequestParameterException ex) {
        return error(HttpStatus.BAD_REQUEST, "Pflichtparameter „" + ex.getParameterName() + "“ fehlt.");
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiError> typeMismatch(MethodArgumentTypeMismatchException ex) {
        return error(HttpStatus.BAD_REQUEST, "Parameter „" + ex.getName()
                + "“ hat ein ungültiges Format (erwartet: " + expected(ex.getRequiredType()) + ").");
    }

    @ExceptionHandler(NotFoundException.class)
    public ResponseEntity<ApiError> notFound(NotFoundException ex) {
        return error(HttpStatus.NOT_FOUND, ex.getMessage());
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ApiError> noResource(NoResourceFoundException ex) {
        return error(HttpStatus.NOT_FOUND, "Endpunkt nicht gefunden.");
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiError> methodNotAllowed(HttpRequestMethodNotSupportedException ex) {
        return error(HttpStatus.METHOD_NOT_ALLOWED, "Methode nicht erlaubt: die API ist schreibgeschützt (nur GET).");
    }

    /**
     * Product database unreachable (ADR-0006): 503 with a German message, without falling back to the monolith -
     * only this product is affected. The pool reports this after at most 2 s.
     */
    @ExceptionHandler({DataAccessResourceFailureException.class, TransientDataAccessException.class})
    public ResponseEntity<ApiError> databaseDown(RuntimeException ex, HttpServletRequest request) {
        String[] parts = request.getRequestURI().split("/");
        String product = parts.length > 2 && "api".equals(parts[1]) ? ProductCatalog.name(parts[2]) : "diesem Produkt";
        LOG.warn("Datenbank nicht erreichbar: {}", ex.getMessage());
        return error(HttpStatus.SERVICE_UNAVAILABLE, "Die Datenbank von " + product + " ist nicht erreichbar.");
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiError> unexpected(Exception ex) {
        if (ex instanceof ErrorResponse er) {
            return error(er.getStatusCode(), "Die Anfrage konnte nicht verarbeitet werden.");
        }
        LOG.error("Unerwarteter Fehler", ex);
        return error(HttpStatus.INTERNAL_SERVER_ERROR, "Interner Fehler. Bitte später erneut versuchen.");
    }

    private static String expected(Class<?> type) {
        if (type == int.class || type == Integer.class || type == long.class || type == Long.class) {
            return "ganze Zahl";
        }
        if (type == double.class || type == Double.class) {
            return "Zahl mit Dezimalpunkt";
        }
        return "gültiger Wert";
    }

    private static ResponseEntity<ApiError> error(HttpStatusCode status, String message) {
        return ResponseEntity.status(status).body(new ApiError(message));
    }
}
