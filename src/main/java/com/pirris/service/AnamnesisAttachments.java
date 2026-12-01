package com.pirris.service;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.pirris.resource.error.BusinessRuleException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/** Reuses stored file bytes on web writes without changing the document read by Swift. */
@ApplicationScoped
class AnamnesisAttachments {

    @Inject
    ObjectMapper json;

    String restore(String stored, String draft) {
        if (draft.isEmpty()) {
            return draft;
        }
        try {
            JsonNode history = json.readTree(draft);
            if (history == null || !history.isArray()) {
                throw invalidDraft();
            }
            Map<String, JsonNode> retained = null;
            boolean restored = false;
            for (JsonNode version : history) {
                if (!version.path("id").isTextual() || !version.path("attachments").isArray()) {
                    throw invalidDraft();
                }
                for (JsonNode file : version.path("attachments")) {
                    if (!(file instanceof ObjectNode object) || !file.path("id").isTextual()) {
                        throw invalidDraft();
                    }
                    if (file.path("data").isTextual()) {
                        continue;
                    }
                    if (file.has("data")) {
                        throw invalidDraft();
                    }
                    if (retained == null) {
                        retained = storedFiles(stored);
                    }
                    JsonNode data = retained.get(key(version, file));
                    if (data == null) {
                        throw new BusinessRuleException("Un allegato dell'anamnesi non è più disponibile.");
                    }
                    object.set("data", data);
                    restored = true;
                }
            }
            return restored ? json.writeValueAsString(history) : draft;
        } catch (JsonProcessingException malformed) {
            throw invalidDraft();
        }
    }

    private Map<String, JsonNode> storedFiles(String stored) throws JsonProcessingException {
        Map<String, JsonNode> files = new HashMap<>();
        JsonNode history = json.readTree(stored);
        if (history == null || !history.isArray()) {
            return files;
        }
        for (JsonNode version : history) {
            for (JsonNode file : version.path("attachments")) {
                if (file.path("data").isTextual()) {
                    files.put(key(version, file), file.get("data"));
                }
            }
        }
        return files;
    }

    private static String key(JsonNode version, JsonNode file) {
        return (version.path("id").asText() + "/" + file.path("id").asText()).toUpperCase(Locale.ROOT);
    }

    private static BusinessRuleException invalidDraft() {
        return new BusinessRuleException("Formato dell'anamnesi non valido.");
    }
}
