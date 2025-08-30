;; UserRegistry Contract
;; Manages user and expert registrations, profiles, reputations, and certifications for the ComplaintOracle system.
;; Includes admin controls, reputation history, and verification for trust and transparency.

(define-trait admin-trait
  ((is-admin (principal) (response bool uint)))
)

(define-constant ERR-ALREADY-REGISTERED u100)
(define-constant ERR-NOT-REGISTERED u101)
(define-constant ERR-NOT-EXPERT u102)
(define-constant ERR-UNAUTHORIZED u103)
(define-constant ERR-INVALID-INPUT u104)
(define-constant ERR-NOT-ADMIN u105)
(define-constant ERR-REPUTATION-UNDERFLOW u106)
(define-constant ERR-MAX-HISTORY-REACHED u107)
(define-constant MAX-HISTORY-LENGTH u50)
(define-constant MAX-NAME-LENGTH u50)
(define-constant MAX-BIO-LENGTH u200)
(define-constant MAX-CERT-LENGTH u100)

(define-data-var admin principal tx-sender)

(define-map users principal 
  {
    name: (string-ascii 50),
    bio: (optional (string-utf8 200)),
    is-expert: bool,
    reputation: uint,
    verified: bool,
    registration-timestamp: uint
  }
)

(define-map expert-certifications principal (list 5 (string-utf8 100)))
(define-map reputation-history principal (list 50 {delta: int, reason: (string-ascii 100), timestamp: uint}))

(define-public (set-admin (new-admin principal))
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-ADMIN))
    (var-set admin new-admin)
    (ok true)))

(define-read-only (is-admin (account principal))
  (ok (is-eq account (var-get admin))))

(define-public (register (name (string-ascii 50)) (bio (optional (string-utf8 200))) (is-expert bool))
  (let ((caller tx-sender))
    (asserts! (<= (len name) MAX-NAME-LENGTH) (err ERR-INVALID-INPUT))
    (match bio some-bio (asserts! (<= (len some-bio) MAX-BIO-LENGTH) (err ERR-INVALID-INPUT)) true)
    (asserts! (not (is-some (map-get? users caller))) (err ERR-ALREADY-REGISTERED))
    (map-set users caller 
      {
        name: name,
        bio: bio,
        is-expert: is-expert,
        reputation: u0,
        verified: false,
        registration-timestamp: block-height
      })
    (if is-expert
      (map-set expert-certifications caller (list))
      true)
    (map-set reputation-history caller (list))
    (ok true)))

(define-public (update-profile (name (optional (string-ascii 50))) (bio (optional (string-utf8 200))))
  (let ((caller tx-sender)
        (current-profile (unwrap! (map-get? users caller) (err ERR-NOT-REGISTERED))))
    (match name some-name (asserts! (<= (len some-name) MAX-NAME-LENGTH) (err ERR-INVALID-INPUT)) true)
    (match bio some-bio (asserts! (<= (len some-bio) MAX-BIO-LENGTH) (err ERR-INVALID-INPUT)) true)
    (map-set users caller
      (merge current-profile 
        {
          name: (default-to (get name current-profile) name),
          bio: bio
        }))
    (emit-event "profile-updated")
    (ok true)))

(define-public (add-certification (cert (string-utf8 100)))
  (let ((caller tx-sender)
        (profile (unwrap! (map-get? users caller) (err ERR-NOT-REGISTERED)))
        (certs (default-to (list) (map-get? expert-certifications caller))))
    (asserts! (get is-expert profile) (err ERR-NOT-EXPERT))
    (asserts! (<= (len cert) MAX-CERT-LENGTH) (err ERR-INVALID-INPUT))
    (asserts! (< (len certs) u5) (err ERR-INVALID-INPUT))
    (map-set expert-certifications caller (append certs cert))
    (emit-event "certification-added")
    (ok true)))

(define-public (verify-user (user principal))
  (let ((profile (map-get? users user)))
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-ADMIN))
    (match profile some-profile
      (begin
        (map-set users user (merge some-profile {verified: true}))
        (emit-event "user-verified")
        (ok true))
      (err ERR-NOT-REGISTERED))))

(define-public (update-reputation (user principal) (delta int) (reason (string-ascii 100)))
  (let ((profile (unwrap! (map-get? users user) (err ERR-NOT-REGISTERED)))
        (current-rep (get reputation profile))
        (history (default-to (list) (map-get? reputation-history user))))
    (asserts! (or (is-eq tx-sender (var-get admin)) (is-eq tx-sender user)) (err ERR-UNAUTHORIZED))
    (asserts! (< (len history) MAX-HISTORY-LENGTH) (err ERR-MAX-HISTORY-REACHED))
    (if (< delta 0)
      (asserts! (>= current-rep (to-uint (- 0 delta))) (err ERR-REPUTATION-UNDERFLOW))
      true)
    (let ((new-rep (if (> delta 0) (+ current-rep (to-uint delta)) (- current-rep (to-uint (- delta))))))
      (map-set users user (merge profile {reputation: new-rep}))
      (map-set reputation-history user (append history {delta: delta, reason: reason, timestamp: block-height}))
      (emit-event "reputation-updated")
      (ok new-rep))))

(define-read-only (get-profile (user principal))
  (map-get? users user))

(define-read-only (get-certifications (expert principal))
  (ok (default-to (list) (map-get? expert-certifications expert))))

(define-read-only (get-reputation-history (user principal))
  (ok (default-to (list) (map-get? reputation-history user))))

(define-read-only (get-user-count)
  (ok (fold count-users (keys users) u0)))

(define-private (count-users (key principal) (acc uint))
  (+ acc u1))

(define-public (ban-user (user principal))
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-ADMIN))
    (match (map-get? users user)
      profile (begin
        (map-set users user (merge profile {reputation: u0, verified: false}))
        (emit-event "user-banned")
        (ok true))
      (err ERR-NOT-REGISTERED))))

(define-private (emit-event (event (string-ascii 100)))
  (print {event: event, sender: tx-sender, block-height: block-height}))

(define-read-only (is-active-user (user principal))
  (match (map-get? users user)
    profile (ok (> (get reputation profile) u0))
    (err ERR-NOT-REGISTERED)))