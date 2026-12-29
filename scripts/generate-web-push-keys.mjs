import { generateKeyPairSync } from "node:crypto";
import { writeFileSync } from "node:fs";
const output=process.argv[2];
if(!output)throw new Error("Pass a new private output file path; keys are never printed to the terminal");
const {privateKey,publicKey}=generateKeyPairSync("ec",{namedCurve:"prime256v1"});
const jwk=publicKey.export({format:"jwk"});
const raw=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,"base64url"),Buffer.from(jwk.y,"base64url")]);
writeFileSync(output,JSON.stringify({WEB_PUSH_PUBLIC_KEY:raw.toString("base64url"),WEB_PUSH_PRIVATE_KEY_PEM:privateKey.export({type:"pkcs8",format:"pem"})},null,2),{flag:"wx",mode:0o600});
console.log("Created VAPID key file. Keep the private key out of Git and reuse it across releases.");
