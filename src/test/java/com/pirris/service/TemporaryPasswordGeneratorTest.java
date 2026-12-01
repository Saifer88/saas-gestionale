package com.pirris.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import java.util.Set;

import org.junit.jupiter.api.Test;

class TemporaryPasswordGeneratorTest {

    @Test
    void hasFixedLengthAndOnlyUnambiguousCharacters() {
        for (int i = 0; i < 500; i++) {
            String p = TemporaryPasswordGenerator.generate();
            assertEquals(12, p.length());
            for (char c : p.toCharArray()) {
                assertTrue(TemporaryPasswordGenerator.ALPHABET.indexOf(c) >= 0, "unexpected " + c);
                assertTrue("0O1lI".indexOf(c) < 0, "ambiguous " + c);
            }
        }
    }

    @Test
    void drawsAreUnique() {
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < 2000; i++) {
            seen.add(TemporaryPasswordGenerator.generate());
        }
        assertEquals(2000, seen.size());
    }
}
