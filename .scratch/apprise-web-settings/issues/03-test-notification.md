# 03: Send an Apprise test notification

**What to build:** A Superuser can explicitly send one test notification through the saved global route from Settings and understand whether the send succeeded, failed, or has an uncertain outcome. The test works with an existing Apprise route and does not depend on destination editing being implemented.

**Blocked by:** 01 — Configure the Apprise connection.

**Status:** ready-for-agent

- [ ] A Superuser can send an explicit test notification through the saved route and receives a clear, accurate result.
- [ ] An ambiguous timeout or network failure is not reported as a confirmed delivery failure and is not retried automatically.
- [ ] A test send does not create a normal notification event or inbox entry. Other roles and requests without CSRF protection are refused.
- [ ] The API contract, deterministic upstream success and failure fixtures, authorization, CSRF, and keyboard and phone interactions cover the flow.
- [ ] Operator documentation explains setup, environment overrides, test behavior and the concurrent-edit limitation. Any real-service delivery not verified is identified separately.
