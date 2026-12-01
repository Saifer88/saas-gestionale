package com.pirris.resource;

import com.fasterxml.jackson.core.StreamReadConstraints;
import com.fasterxml.jackson.databind.ObjectMapper;

import io.quarkus.jackson.ObjectMapperCustomizer;
import jakarta.enterprise.context.ApplicationScoped;

@ApplicationScoped
class JsonReadLimits implements ObjectMapperCustomizer {

    @Override
    public void customize(ObjectMapper mapper) {
        // Anamnesis is a JSON string containing base64. Keep it bounded by the HTTP body limit.
        mapper.getFactory().setStreamReadConstraints(mapper.getFactory().streamReadConstraints()
                .rebuild().maxStringLength(40 * 1024 * 1024).build());
    }
}
