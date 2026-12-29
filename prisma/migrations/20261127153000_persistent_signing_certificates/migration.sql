CREATE TABLE "E2EESigningCertificate" (
    "userId" TEXT NOT NULL,
    "rsaFingerprint" TEXT NOT NULL,
    "signingFingerprint" TEXT NOT NULL,
    "rsaPublicKey" TEXT NOT NULL,
    "signingPublicKey" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "E2EESigningCertificate_pkey" PRIMARY KEY ("userId", "rsaFingerprint", "signingFingerprint"),
    CONSTRAINT "E2EESigningCertificate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
