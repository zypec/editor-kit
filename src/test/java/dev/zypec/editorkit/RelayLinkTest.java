package dev.zypec.editorkit;

import org.junit.jupiter.api.Test;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class RelayLinkTest {

    private static final byte[] KEY = "0123456789abcdef".getBytes(StandardCharsets.US_ASCII);

    /**
     * The layout web/net/relay.js unseals: the key's id, the IV, then the sealed text, with "P" (the
     * plugin's direction) as the associated data.
     */
    @Test
    void anAnswerIsSealedTheWayThePageOpensIt() throws Exception {
        var sealed = RelayLink.seal(KEY, "{\"t\":\"end\"}".getBytes(StandardCharsets.UTF_8));
        assertArrayEquals(Arrays.copyOf(MessageDigest.getInstance("SHA-256").digest(KEY), 8), Arrays.copyOf(sealed, 8));

        var cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(KEY, "AES"), new GCMParameterSpec(128, sealed, 8, 12));
        cipher.updateAAD("P".getBytes(StandardCharsets.US_ASCII));
        assertEquals("{\"t\":\"end\"}", new String(cipher.doFinal(sealed, 20, sealed.length - 20), StandardCharsets.UTF_8));
    }

    /**
     * What the page seals ("B", the browser's direction) is what the plugin opens, and nothing sealed
     * the other way round is.
     */
    @Test
    void onlyTheBrowsersDirectionIsOpened() throws Exception {
        var iv = new byte[12];
        var cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(KEY, "AES"), new GCMParameterSpec(128, iv));
        cipher.updateAAD("B".getBytes(StandardCharsets.US_ASCII));
        var body = cipher.doFinal("hi".getBytes(StandardCharsets.UTF_8));
        var frame = ByteBuffer.allocate(8 + 12 + body.length).put(RelayLink.keyId(KEY)).put(iv).put(body).array();
        assertEquals("hi", new String(RelayLink.open(KEY, frame, 8), StandardCharsets.UTF_8));

        var back = RelayLink.seal(KEY, "hi".getBytes(StandardCharsets.UTF_8));
        assertThrows(Exception.class, () -> RelayLink.open(KEY, back, 8));
    }

    @Test
    void aDemoKeyIsSixteenBytes() {
        assertThrows(IllegalArgumentException.class, () -> RelayLink.to("https://relay.example").demo("secret", new byte[8], () -> {
        }));
    }
}
