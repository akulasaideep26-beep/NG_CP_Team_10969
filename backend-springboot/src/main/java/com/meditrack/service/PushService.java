package com.meditrack.service;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class PushService {

    private final String publicKey;
    private final String privateKey;

    public PushService(
            @Value("${app.vapid.public-key:}") String publicKey,
            @Value("${app.vapid.private-key:}") String privateKey) {
        this.publicKey = publicKey != null ? publicKey.trim() : "";
        this.privateKey = privateKey != null ? privateKey.trim() : "";
    }

    public boolean isWebPushConfigured() {
        return !publicKey.isEmpty() && !privateKey.isEmpty();
    }

    public String getPublicVapidKey() {
        return isWebPushConfigured() ? publicKey : null;
    }

    public Map<String, Object> sendWebPushToUser(Integer userId, Map<String, Object> payload) {
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("sentCount", 0);
        res.put("configured", isWebPushConfigured());
        res.put("reason", isWebPushConfigured()
                ? "Using in-app notification banner and local browser notifications."
                : "VAPID keys are not configured on the server. Using in-app notification banner and local browser notifications.");
        return res;
    }
}
