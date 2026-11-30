package com.pirris.resource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;

import com.pirris.resource.error.ApiError;
import com.pirris.resource.error.NotImplementedExceptionMapper;

import jakarta.ws.rs.core.Response;
import org.junit.jupiter.api.Test;

/**
 * A service stub ({@code UnsupportedOperationException}) answers 501 Not
 * Implemented with an {@code ApiError} body, not 500. No endpoint is a stub
 * today; this keeps the 501 mapping covered for future stubs (Report).
 */
class NotImplementedStubTest {

    @Test
    void unsupportedOperationMapsTo501() {
        Response response = new NotImplementedExceptionMapper().toResponse(new UnsupportedOperationException("x"));
        assertEquals(501, response.getStatus());
        ApiError body = assertInstanceOf(ApiError.class, response.getEntity());
        assertEquals(501, body.status());
        assertEquals("Not Implemented", body.error());
        assertEquals("x", body.message());
    }
}
