// A pretend passkey for the API tests (Sprint 51, shared since Sprint 69), so no real device or browser is needed.
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import { encodeCbor, type Cbor } from "../cbor";

const b64u = (b: Uint8Array) => Buffer.from(b).toString("base64url");

/** A pretend passkey: a P-256 key pair and a use counter, answering as a phone would. */
export class FakePasskey {
  readonly id = randomBytes(32);
  private readonly key: { privateKey: KeyObject; publicKey: KeyObject } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  count = 0;
  constructor(private readonly rpId: string, private readonly origin: string) {}

  private authData(flags: number, extra = Buffer.alloc(0)) {
    const head = Buffer.alloc(37);
    createHash("sha256").update(this.rpId).digest().copy(head, 0);
    head[32] = flags;
    head.writeUInt32BE(this.count, 33);
    return Buffer.concat([head, extra]);
  }

  private cose() {
    const jwk = this.key.publicKey.export({ format: "jwk" });
    const m = new Map<Cbor, Cbor>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x!, "base64url")], [-3, Buffer.from(jwk.y!, "base64url")]]);
    return Buffer.from(encodeCbor(m));
  }

  create(challenge: string, flags = 0x45) {
    const idLen = Buffer.alloc(2); idLen.writeUInt16BE(this.id.length);
    const authData = this.authData(flags, Buffer.concat([Buffer.alloc(16), idLen, this.id, this.cose()]));
    const att = new Map<Cbor, Cbor>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]);
    const client = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge, origin: this.origin }));
    return { credentialId: b64u(this.id), clientDataJSON: b64u(client), attestationObject: b64u(encodeCbor(att)) };
  }

  get(challenge: string, opts: { origin?: string; count?: number } = {}) {
    this.count = opts.count ?? this.count + 1;
    const authData = this.authData(0x05);
    const client = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin: opts.origin ?? this.origin }));
    const signature = sign("sha256", Buffer.concat([authData, createHash("sha256").update(client).digest()]), this.key.privateKey);
    return { credentialId: b64u(this.id), clientDataJSON: b64u(client), authenticatorData: b64u(authData), signature: b64u(signature) };
  }
}
