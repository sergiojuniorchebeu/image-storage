/**
 * Bridges Cloudbase's WebAuthn JSON (base64url strings) and the browser API
 * (ArrayBuffers). Kept manual so it works on browsers without
 * PublicKeyCredential.parseCreationOptionsFromJSON().
 */

type Json = Record<string, unknown>;

export function b64urlToBuffer(value: string): ArrayBuffer {
    const base64 = value
        .replace(/-/g, '+')
        .replace(/_/g, '/')
        .padEnd(Math.ceil(value.length / 4) * 4, '=');
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    return bytes.buffer;
}

export function bufferToB64url(buffer: ArrayBuffer | ArrayBufferView): string {
    const bytes =
        buffer instanceof ArrayBuffer
            ? new Uint8Array(buffer)
            : new Uint8Array(
                  buffer.buffer,
                  buffer.byteOffset,
                  buffer.byteLength,
              );
    let binary = '';
    bytes.forEach((b) => (binary += String.fromCharCode(b)));

    return btoa(binary)
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}

function descriptors(
    list: unknown,
): PublicKeyCredentialDescriptor[] | undefined {
    if (!Array.isArray(list)) return undefined;

    return list.map((item: Json) => ({
        type: 'public-key',
        id: b64urlToBuffer(item.id as string),
        transports: item.transports as AuthenticatorTransport[] | undefined,
    }));
}

export function toCreationOptions(
    json: Json,
): PublicKeyCredentialCreationOptions {
    const user = json.user as Json;

    return {
        ...(json as unknown as PublicKeyCredentialCreationOptions),
        challenge: b64urlToBuffer(json.challenge as string),
        user: {
            ...(user as unknown as PublicKeyCredentialUserEntity),
            id: b64urlToBuffer(user.id as string),
        },
        excludeCredentials: descriptors(json.excludeCredentials),
    };
}

export function toRequestOptions(
    json: Json,
): PublicKeyCredentialRequestOptions {
    return {
        ...(json as unknown as PublicKeyCredentialRequestOptions),
        challenge: b64urlToBuffer(json.challenge as string),
        allowCredentials: descriptors(json.allowCredentials),
    };
}

export function credentialToJson(credential: PublicKeyCredential): Json {
    const response = credential.response;
    const base = {
        id: credential.id,
        rawId: bufferToB64url(credential.rawId),
        type: credential.type,
    };

    if (response instanceof AuthenticatorAttestationResponse) {
        return {
            ...base,
            response: {
                clientDataJSON: bufferToB64url(response.clientDataJSON),
                attestationObject: bufferToB64url(response.attestationObject),
                transports:
                    typeof response.getTransports === 'function'
                        ? response.getTransports()
                        : [],
            },
        };
    }

    const assertion = response as AuthenticatorAssertionResponse;

    return {
        ...base,
        response: {
            clientDataJSON: bufferToB64url(assertion.clientDataJSON),
            authenticatorData: bufferToB64url(assertion.authenticatorData),
            signature: bufferToB64url(assertion.signature),
            userHandle: assertion.userHandle
                ? bufferToB64url(assertion.userHandle)
                : null,
        },
    };
}
