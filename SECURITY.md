# Security Policy

Please report vulnerabilities privately through **GitHub → Security → Report a vulnerability** on this repository rather than in a public issue. We aim to reply within 7 days.

In scope: the extension (XSS in popup/report from server or site data, permission misuse) and the server (SSRF beyond the documented checks, auth bypass, cache poisoning, rate-limit bypass).

The server is designed to make only passive checks: TLS handshakes, single `GET` requests and DNS lookups against the requested hostname. A way to make it do anything else counts as a vulnerability.
