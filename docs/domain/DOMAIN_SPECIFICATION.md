# DOMAIN_SPECIFICATION.md

[아키텍처 인덱스](../architecture/00-document-index.md) · [Web 범위](../web/PRODUCT.md) · [Console 범위](../console/PRODUCT.md)

업무 정책 담당자가 역할·상태·불변 조건을 변경할 때 갱신한다. 명세에는 구현 전 모델도 포함된다. [전환 이력](../archive/README.md)과 제품별 적용 범위를 함께 확인한다. 공동 응원법 편집과 승인 파이프라인은 기획 초기다. 관련 모델로 현행 업무 권한을 추론하지 않는다.

> 프로젝트: **어이어이 바위게**
>
> 문서 성격: Product Domain Specification / Development Contract / Test Oracle / Operations Policy  
> 상태: **Baseline v1.19 — 2026-12-27 Console 푸시 워커 전환과 대기 인계**
> 목적: 본 문서는 서비스의 도메인 용어, 정책, 권한, 상태 전이, 데이터 생명주기, 핵심 워크플로, ERD, 테스트 기준, 운영 규칙을 하나의 기준으로 고정한다.  
> 우선순위: 구현 편의보다 **도메인 일관성, 이력 보존, 운영 가능성, 개인정보 최소화, 어뷰징 내성**을 우선한다.

---

## 1. 문서 목적

어이어이 바위게는 단순한 곡별 응원법 모음이 아니다.

서비스의 핵심은 다음 네 가지다.

1. **곡별 응원법을 CONCERT / FESTIVAL 모드로 분리해 제공한다.**
2. **P07은 데이터·공개 조회와 기존 저장 호환에 한정한다. 새 관리자 편집과 제안 → 토론 → 검토 → Revision 승인은 후속 계약이다.**
3. **특정 사용자가 콘텐츠를 소유하지 않고, 서비스가 공동 콘텐츠를 관리하며 사용자는 Contributor로 기여한다.**
4. **공연 일정과 응원법 모드를 연동해 지금 필요한 응원법을 사용자에게 우선 제시한다.**

본 문서는 다음 질문의 최종 기준으로 사용한다.

- 이 사용자는 이 액션을 할 수 있는가?
- 이 데이터는 삭제 가능한가?
- Revision 승인 후 어떤 데이터가 동결되는가?
- 미해결 토론은 다음 Revision으로 어떻게 이관되는가?
- 탈퇴 시 개인정보와 기여 이력은 어떻게 처리되는가?
- 신고·제재·감사 로그는 어떤 생명주기를 가지는가?
- Google/Kakao 연결은 계정 생성인가, 로그인 수단 추가인가?
- CONCERT와 FESTIVAL 응원법은 언제 어떤 규칙으로 변경 가능한가?
- 공연 일정이 있을 때 어떤 응원법을 기본 노출하는가?
- Waveform 데이터가 없을 때 서비스는 어떻게 동작하는가?

---

# 2. Domain Principles

## DP-001. Account와 Authentication Method를 분리한다

`Account`는 어이어이 바위게 내부의 사용자 주체다.

Email/Password, Google, Kakao는 이 Account를 인증하기 위한 수단이다.

```text
Account
├─ PasswordCredential   // 필수
├─ OAuthIdentity(GOOGLE) // 선택
└─ OAuthIdentity(KAKAO)  // 선택
```

외부 Provider의 email, provider subject 또는 PasswordCredential 자체가 Account의 identity가 되어서는 안 된다.

모든 도메인 FK는 `accountId`를 기준으로 한다.

---

## DP-002. 콘텐츠에는 소유자가 없다

CheerGuide는 특정 사용자의 소유물이 아니다.

사용자는 콘텐츠를 소유하는 것이 아니라 **변경을 제안하고 토론하고 기여한다.**

```text
잘못된 모델
CheerGuide.ownerAccountId

권장 모델
Contribution.proposedByAccountId
Revision.createdByAccountId
DiscussionThread.createdByAccountId
DiscussionComment.authorAccountId
```

사용자 프로필에는 GitHub Contributor처럼 기여 이력을 노출할 수 있다.

---

## DP-003. 승인된 Revision은 immutable이다

승인된 Revision은 수정하지 않는다.

오류가 발견되면 기존 Revision을 다시 열지 않고 다음 Revision을 생성한다.

```text
v3 APPROVED
↓ 오류 발견
v4 DRAFT 생성
↓
v4 REVIEW
↓
v4 APPROVED
```

---

## DP-004. 토론은 Revision에 귀속된다

DiscussionThread는 특정 Revision에 대한 논의다.

Revision이 승인되면 해당 Revision의 Discussion은 동결된다.

미해결 Thread는 다음 Revision으로 **이동하지 않고 Fork**한다.

---

## DP-005. 데이터 생명주기와 Account 생명주기를 분리한다

탈퇴는 도메인 데이터의 연쇄 삭제를 의미하지 않는다.

```text
Account 탈퇴
→ 인증수단 제거
→ 개인정보 제거/비식별화
→ Account tombstone 유지
→ Contribution/Revision/Thread/Comment 유지
```

---

## DP-006. CONCERT와 FESTIVAL은 독립된 CheerGuide다

하나의 Song은 최대 두 개의 Guide Mode를 가진다.

```text
Song
├─ CheerGuide(CONCERT)
└─ CheerGuide(FESTIVAL)
```

두 Guide는 각각 별도의 Revision history와 Discussion history를 가진다.

---

## DP-007. Waveform은 보조 데이터다

응원법 Cue가 SSOT다.

Waveform은 Cue를 시각적으로 생성·편집하기 위한 편의 데이터이며 없어도 응원법 기능은 정상 동작해야 한다.

---

## DP-008. 도메인 identity는 UUIDv7 단일 PK를 사용한다

2026-10-26 사용자 결정으로 Account·Album·Song 및 이후 독립 도메인 엔티티는 내부 PK와
외부 DTO에 같은 UUIDv7을 사용한다. 영구 정수 PK + public_id를 두지 않는다. FK와 1:1 공유
PK는 부모 UUID를 사용하며 순서·카운터·version은 숫자로 유지한다. UUID는 인가 증명이 아니다.

기존 Album·Song의 내용·관계·공개 slug·자산 URL을 보존한다. 지정 Console 관리자의
credential/MFA 재등록을 다른 계정·콘텐츠의 초기화로 확대하지 않는다. 공개 가입 폐쇄 정책도 유지한다.
인증 challenge의 기존 UUIDv4와 rate-limit 자연 복합 PK는 별도 계약으로 보존한다.

목표 계약이며 현재 숫자 스키마/DTO의 전환 완료 선언이 아니다. 전환 이유와 적용 경계는
[ADR 0009](../adr/0009-uuid-domain-identity.md), 실제 진행 상태는 [WORK](../WORK.md)가 소유한다.

---

# 3. Domain Glossary

| 용어 | 정의 |
|---|---|
| Account | 서비스 내부의 사용자 identity. 공개 프로필/인증수단/역할의 기준 주체 |
| Profile | nickname, avatar 등 공개 사용자 정보 |
| PasswordCredential | Email/Password 로그인을 위한 자격 정보 |
| OAuthIdentity | 기존 Account에 연결된 Google/Kakao 외부 인증 identity |
| Role | USER / REVIEWER / ADMIN |
| Artist | 응원법 대상 아티스트 |
| Song | 곡 |
| CheerGuide | 특정 Song의 특정 Mode에 대한 응원법 aggregate |
| GuideMode | CONCERT 또는 FESTIVAL. 공식 여부는 별도 출처 속성 |
| CheerGuideSnapshot | P07 이관/호환 저장의 불변 내용과 기준 영상 |
| CheerGuidePublication | P07의 대상 snapshot·공개/중단 조치·행위자 기록 |
| Revision | CheerGuide의 변경 후보 또는 승인된 immutable snapshot |
| Contribution | 사용자가 제안한 응원법 변경 단위 |
| DiscussionThread | 특정 Revision의 하나의 독립 논점 |
| DiscussionComment | Thread 내부의 시간순 댓글 |
| CommentMention | 댓글에서 특정 Account를 구조적으로 언급한 정보 |
| PerformanceSchedule | 아티스트의 공연/방송/행사 일정 |
| Notification | 사용자에게 전달되는 인앱 알림 |
| Report | 특정 콘텐츠/행위에 대한 사용자 신고 |
| Sanction | 특정 Account에 부여되는 기능 제한 또는 계정 정지 |
| AuditLog | 운영자/검수자의 중요 행위 기록 |
| SecurityEvent | 로그인/비밀번호/OAuth 등 보안 관련 이벤트 |
| Waveform | 음원 분석으로 생성된 파형 데이터 |
| CheerCue | 응원법의 시간축 상 구간/행위 단위 |
| HomeCarousel | 홈 한 곳의 운영 이미지 구성. 저장한 초안과 현재 공개본을 별도로 관리 |
| Tombstone Account | 탈퇴 후 개인정보는 제거됐지만 참조 무결성을 위해 남겨둔 Account record |

---

# 4. Actors & Roles

## 4.1 Guest

로그인하지 않은 사용자.

원칙:

> **Read Public / Write Authenticated / Moderation Authorized**

허용:
- Artist 조회
- Song 조회
- CheerGuide 조회
- Revision 조회
- Discussion 조회
- PerformanceSchedule 조회
- 검색

금지:
- Contribution 제안
- Thread 작성
- Comment 작성
- 신고
- 알림
- 프로필 편집

---

## 4.2 USER

일반 회원.

권한:
- Contribution 생성
- DiscussionThread 생성
- DiscussionComment 생성
- 본인 Comment 제한적 수정/삭제
- Report 생성
- OAuthIdentity 연결/해제
- Profile 관리
- Contributor history 조회

---

## 4.3 REVIEWER

콘텐츠 검수 담당.

USER 권한에 추가:
- Thread `RESOLVED`
- Thread `REJECTED`
- Thread carry-over 여부 결정
- Thread 검토 의견 작성
- Revision 검토 참여

금지:
- Revision 최종 APPROVE / REJECT
- Sanction 생성
- Account suspension
- Role 변경
- 일반 사용자 개인정보 접근

---

## 4.4 ADMIN

> **전환 전 기준** · 아래 역할 설명과 §5의 과거 표는 [이전 계정 체계](../archive/CONSOLE.md)의 근거다. 현재 Console은 §4.5를 적용한다. 이 문서에 등장하는 Revision·승인 예시는 공동 편집의 담당자·자기 승인·검토 순서나 추가 위임 권한을 확정하지 않는다.

최종 발행권자이자 운영자.

REVIEWER 권한에 추가:
- Revision APPROVE
- Revision REJECT
- 공식 CONCERT Guide 잠금/해제 정책 적용
- Report 처리
- Sanction 생성/해제
- Account suspension
- Role 변경
- Audit 조회
- Waveform source 등록 및 분석 job 실행
- PerformanceSchedule 관리 및 GuideMode override

작은 운영 조직을 고려하여 ADMIN은 본인이 생성한 Revision도 승인할 수 있다.  
단, 모든 승인/거절 행위는 AuditLog에 남겨야 한다.

---

## 4.5 P12 Console 역할과 권한 (2026-12-13)

기존 §4.4와 §5의 `ADMIN`은 전환 전 계정 역할이다. P12 전환 후 Console에서는 아래 계약을
우선한다. 기존 계정을 이름만 보고 슈퍼관리자로 승격하거나 기존 권한을 합산하지 않는다.

- 시스템 역할은 `SUPER_ADMIN` 하나다. Console에서 그 정의를 수정·삭제하거나 같은 이름으로
  사용자 정의 역할을 만들 수 없다. 마지막으로 로그인 가능한 슈퍼관리자를 회수·정지할 수 없다.
- 일반 관리자 `ADMIN`도 사용자 정의 역할이다. 슈퍼관리자는 배포 없이 Console에서 역할을
  생성하고 허용된 업무 권한을 조합·변경하며 초대 대상과 기존 관리자에게 할당·회수한다.
  역할명에 따른 암묵적 권한은 없다. 사용 중인 역할은 배정과 유효한 초대를 먼저 정리한다.
- 관리자·역할 관리, 감사 이력 조회, 최종 승인과 공개는 슈퍼 전용이다. 타인 인증 비밀 조회와
  감사 이력 변조는 누구에게도 허용하지 않는다. 새 업무 권한과 위임 범위 변경에는 코드 검토가 필요하다.
- 저장된 권한 변경은 기존 세션의 다음 요청부터 적용한다. 배정된 역할이 없거나 유효하지 않으면
  관리 권한을 부여하지 않는다. 공개 웹의 조회 권한은 Console 접근 근거로 쓰지 않는다.

#### 업무별 권한과 Operator 연결 (2026-12-15, [#500](https://github.com/goldmayo/oioi-bwg/issues/500))

파형 작업자가 곡을 편집하거나 게시할 필요 없이 기존 Rust CLI를 쓸 수 있도록 위임 범위를 나눈다.
아래 표는 P12 인증을 사용하는 조직에 적용한다. 사용자 정의 역할은 한 가지 이상의 업무를 가져야 한다.

| 업무 | 위임 가능한 범위 | 제한 |
| --- | --- | --- |
| 홈 캐러셀 | 조회, 초안 저장, 이미지 업로드 | 저장과 업로드는 각각 조회가 필요하다. 공개·숨김은 슈퍼관리자만 가능하다. |
| Operator | 기존 곡 식별과 파형 조회·등록을 한 묶음으로 승인 | CLI 연결을 켠 환경에서만 사용한다. 곡 관리 화면과 관리 API에는 접근할 수 없다. |
| 계정·역할, 알림, 나머지 관리 화면과 API | 위임 불가 | 최초 등록이 확인된 슈퍼관리자에게만 허용한다. 복구 승인은 별도의 운영자 절차를 따른다. |

캐러셀에서 업로드만 추가로 허용한 경우 결과 주소와 크기를 확인하고 주소를 복사할 수 있다.
초안에 이미지를 추가하거나 기존 항목의 주소·크기를 교체하려면 저장과 업로드 권한이 모두 필요하다.
저장만 추가로 허용한 경우 기존 이미지로 문구·순서·활성 상태를 변경하거나 항목을 삭제할 수 있다
(2026-12-20, #515).

승인한 Console 세션의 종료, MFA 변경, 계정 정지, 역할 교체·회수 또는 파형 권한 회수 시
해당 연결과 교환 전 승인도 효력을 잃는다. 권한을 다시 부여해도 새 연결 승인이 필요하다.
역할 변경과 연결 회수, 감사 기록은 함께 성공하거나 모두 취소된다. 업무별 기록 범위는 [§18.3](#183-console-감사-매트릭스)을 따른다.

#### 인증기 분실 복구 (2026-12-15, [#499](https://github.com/goldmayo/oioi-bwg/issues/499))

일반 관리자와 마지막 슈퍼 관리자 모두 사용 가능한 복구 수단이 없다면 인프라 운영자가 별도 본인
확인 후 보호된 CLI에서만 복구를 승인한다. 이메일 소유, Console 역할, 파형 Operator 연결만으로는
승인할 수 없다. 본인이 현재 비밀번호를 확인하고 새 인증기의 첫 코드를 검증해야 교체가 완료된다.
비밀번호도 분실한 경우는 이 절차로 처리할 수 없다.

승인과 만료만으로 기존 인증기를 삭제하지 않는다. 교체 시 계정 UUID·비밀번호·역할을 유지하고
MFA 버전을 올려 기존 세션·로그인 도전·연결 증명을 무효화한다. 새 인증기로 다시 로그인한다.
마지막 슈퍼의 정지·강등·일반 초기화 금지는 유지한다.

---

# 5. Permission Matrix

> 이 표의 `ADMIN`은 전환 전 역할이다. 현재 Console 업무와 위임 한계는 [§4.5](#45-p12-console-역할과-권한-2026-12-13)를 따른다. 아래 표만으로 공동 응원법 편집의 소유권·담당자나 승인 절차를 결정하지 않는다.

| Action | Guest | USER | REVIEWER | ADMIN |
|---|:---:|:---:|:---:|:---:|
| Artist/Song 조회 | O | O | O | O |
| CheerGuide 조회 | O | O | O | O |
| Revision history 조회 | O | O | O | O |
| Discussion 조회 | O | O | O | O |
| Contribution 생성 | X | O | O | O |
| Thread 생성 | X | O | O | O |
| Comment 생성 | X | O | O | O |
| 본인 Comment 수정 | X | O | O | O |
| 본인 Comment soft delete | X | O | O | O |
| Thread Resolve/Reject | X | X | O | O |
| Revision Approve/Reject | X | X | X | O |
| Report 생성 | X | O | O | O |
| Report 처리 | X | X | X | O |
| Sanction 생성/해제 | X | X | X | O |
| Role 변경 | X | X | X | O |
| Waveform source 등록 | X | X | X | O |
| PerformanceSchedule 관리 | X | X | X | O |
| 홈 이미지 공개본 조회 | O | O | O | O |
| 홈 이미지 초안 조회·저장·업로드·공개·전체 숨김 | X | X | X | O |

> Frozen Revision에 속한 Thread/Comment는 Role과 무관하게 일반 편집이 금지된다.  
> ADMIN의 예외 조치는 일반 update가 아니라 별도 moderation action + audit로 남긴다.

---

# 6. Account & Authentication Policy

## AUTH-001. 회원가입 방식

Account 생성은 **Email + Password 회원가입만 허용**한다.

P06-E부터 공개 회원가입 접수는 중단한다. Web 가입 화면과 가입 OTP 발송·검증·완료 API는
메일 발송, OTP 변경, Account 생성을 수행하지 않는다. 이미 발급·검증된 가입 증명도 접수하지 않는다.
Web은 기존 Account에도 일반 로그인·세션/권한 API를 제공하지 않는 공개 조회 전용이다.
인증·관리는 Console만 제공하며 AUTH-009의 ACTIVE ADMIN·MFA 정책을 따른다.
기존 Account·credential·기여 이력은 삭제하지 않는다. 이전 일반 로그인 유지 전제는 사용자 정정으로
폐기하며, 일반 회원 기능은 별도 요구가 생길 때 추가한다. 아래 가입 방식과 프로세스는 향후 재개 시의 계약이며,
이번 중단이 별도 관리자 생성이나 OAuth 가입을 허용하는 것은 아니다.

2026-10-26 UUID 전환 예외로, 명시적으로 지정한 기존 ACTIVE ADMIN의 credential/MFA만
재등록할 수 있다. Account/Profile은 UUID 매핑으로 보존하고 운영자 전용 경로가 대상·예상 MFA
version·승인 사유·DB 인스턴스를 검증한다. 기존 credential이 없고 MFA가 초기화된 경우에만
새 Email/Password를 등록한다. 이는 신규 Account 생성·권한 승격·공개 가입이나 HTTP bootstrap을
허용하지 않는다. 재등록 후 기존 AUTH-009의 MFA 등록/확인·로그인 절차를 적용한다.

Google/Kakao OAuth는 Account 생성 수단이 아니라 기존 Account에 연결되는 추가 로그인 수단이다.

---

## AUTH-002. 회원가입 프로세스

```text
Email 입력
↓
6자리 OTP 발송
↓
OTP 검증
↓
Password / Nickname 입력
↓
Account 생성
↓
ACTIVE
```

권장 구현:

- OTP: 숫자 6자리
- TTL: 5분
- 재전송 cooldown: 60초
- 한 OTP의 최대 실패 횟수: 5회
- 재발급 시 이전 OTP 즉시 무효화
- 성공 시 OTP 즉시 소모
- Email 기준 시간당 발송 제한
- IP 기준 시간당 발송 제한

초기 rate limit 값:
- Email: 1시간 5회
- IP: 1시간 20회

운영 지표를 보고 조정 가능해야 한다.

---

## AUTH-003. Password Policy

Password는 다음 조건을 만족해야 한다.

- 영문 포함
- 숫자 포함
- 특수문자 포함
- 최소 10자
- 최대 32자

특수문자는 구현에서 명시적인 allowlist를 사용한다.  
SQL 문법과 충돌 우려가 있는 일부 문자를 제품 입력 정책상 제외할 수 있으나, 이는 SQL Injection 방어수단으로 간주하지 않는다.

보안 구현 원칙:
- 모든 SQL은 parameterized query 사용
- 평문 Password 저장 금지
- PasswordHash만 저장
- Password hashing: Argon2id 우선
- 로그에 Password/PasswordHash 기록 금지

---

## AUTH-004. Password Reset

```text
비밀번호 찾기
↓
Email 입력
↓
Reset URL 전송
↓
15분 내 1회 사용
↓
새 Password 설정
↓
모든 기존 Session revoke
↓
재로그인
```

정책:
- reset token TTL: 15분
- 1회용
- 새 token 발급 시 이전 token 무효화
- 계정 존재 여부를 응답에서 노출하지 않는 방향 권장

---

## AUTH-005. Email 변경

```text
로그인 상태
↓
현재 Password 재인증
↓
새 Email 입력
↓
새 Email OTP 인증
↓
Email 교체
↓
모든 기존 Session revoke
```

Email은 서비스 내부 identity가 아니며 변경 가능하다.

---

## AUTH-006. Session

- 다중 기기 로그인 허용
- Password 변경 시 전체 Session revoke
- Email 변경 시 전체 Session revoke
- Account suspension 시 전체 Session revoke
- Account deletion 시 전체 Session revoke
- 사용자가 `모든 기기에서 로그아웃` 실행 가능하도록 확장 가능

---

## AUTH-007. Google/Kakao Account Linking

기존 Email/Password Account에만 연결 가능하다.

```text
로그인된 Account
↓
설정 > Google 연결
↓
Google OAuth 성공
↓
(provider, providerSubject) 미사용 확인
↓
OAuthIdentity 생성
```

동일하게 Kakao도 지원한다.

### Linking invariant

1. OAuthIdentity는 하나의 Account에만 속한다.
2. `(provider, providerSubject)`는 globally unique다.
3. 다른 Account가 이미 보유한 OAuthIdentity는 link할 수 없다.
4. Account merge는 MVP에서 지원하지 않는다.
5. Provider email이 Account email과 같을 필요는 없다.
6. Provider email은 account matching key가 아니다.

---

## AUTH-008. OAuth Unlink

Email/Password Credential이 항상 존재하므로 Google/Kakao는 개별적으로 해제 가능하다.

민감 작업이므로 unlink 전 최근 재인증을 요구하는 방향을 권장한다.

```text
Account
├─ Email/Password // 필수 anchor
├─ Google         // optional
└─ Kakao          // optional
```

---

## AUTH-009. Console MFA 등록과 회수

Console은 비밀번호·ACTIVE ADMIN·활성 MFA·미사용 TOTP가 모두 확인되어야 세션을 발급한다.
제한된 환경의 최초 등록/재등록은 매 요청 비밀번호와 ACTIVE ADMIN을 확인하며 관리 권한을 발급하지 않는다.
pending secret은 재사용하고 동시 setup 응답은 실제 저장된 secret/version을 사용한다.
활성 secret 또는 pending secret의 교체는 운영 reset을 거쳐야 하며 confirm은 pending version을 비교한다.
최초 확인에 성공한 실제 TOTP step도 소모한다. 사용한 step 이하의 코드는 다시 사용할 수 없다.

Account당 MFA 행은 최대 하나다. 최초 version은 1이며 reset/회수 때 단조 증가한다.
reset 후 secret/enabledAt/lastUsedStep은 null이고 행과 version은 보존한다. 재등록으로 version을 초기화하지 않는다.
활성 상태에는 secret과 lastUsedStep이 필수이고 미활성 상태에는 lastUsedStep이 없다.
Password/Email 변경의 Console 회수는 version만 증가시키고 활성 secret/사용 step을 보존한다.
운영 role/status 변경은 Account 변경과 version 증가를 같은 transaction에서 수행한다.
ADMIN 회수·정지뿐 아니라 재승격·복귀에서도 증가시켜 과거 Console 세션이 되살아나지 않게 한다.
미등록 계정의 회수는 secret 없는 version 행을 최초 생성한다. 탈퇴는 version 증가와 secret 제거를 수행한다.

AUTH-004~006의 전체 Session 회수 요구는 그대로 유지한다. 이 정책의 Console version은
Web 전체 Session 회수의 대체가 아니며 그 기존 미구현 범위를 완료로 간주하지 않는다.
P05-A는 persistence 기반이며 로그인/회수 service와 guard의 적용은 후속 P05-B~D에서 검증한다.

---

# 7. Account Lifecycle & Privacy

## 7.1 Account Status

```text
PENDING_VERIFICATION
        ↓
      ACTIVE
        ↓
 ┌──────┴───────┐
SUSPENDED      DELETED
```

---

## 7.2 탈퇴

탈퇴는 물리 Account row 삭제가 아니다.

Console MFA secret도 제거한다. AUTH-009에 따라 증가한 version의 빈 MFA 행은 tombstone에 남긴다.

```text
Account deletion
↓
Credential 제거
OAuthIdentity 제거
Profile 개인정보 제거
Session revoke
Account.status = DELETED
deletedAt 기록
↓
도메인 콘텐츠 유지
```

화면 표시:

```text
탈퇴한 사용자
```

과거 nickname을 일반 화면에서 계속 표시하지 않는다.

---

## 7.3 PII Inventory

| 데이터 | 목적 | 공개 | 탈퇴 시 | 비고 |
|---|---|---:|---|---|
| Email | 로그인/복구 | X | 제거 | 인증정보 |
| PasswordHash | 로그인 | X | 제거 | 절대 로그 금지 |
| Console MFA secret | 관리자 추가 인증 | X | 제거 | 암호화 저장, secret/QR/OTP 로그 금지 |
| Nickname | 공개 기여자 표시 | O | 비식별화 | 탈퇴 후 `탈퇴한 사용자` |
| Avatar | 프로필 | O | 제거 | |
| OAuth provider subject | 추가 로그인 | X | 제거 | unlink 시에도 제거 |
| Security IP | 보안/어뷰징 | X | 보존기간 후 삭제 | 필요 event만 |
| Contribution history | 기여 이력 | O | 유지 | 개인정보와 생명주기 분리 |

---

# 8. Artist / Song / CheerGuide

## 8.0 P07 데이터와 공개 조회

2026-10-26 사용자 지시로 이전 FAN 모드는 CONCERT로, 출처는 `OFFICIAL / FANDOM`으로 구분한다.
2026-10-27 확정 화면 시안에 따라 사용자 선택 탭은 **콘서트 / 페스티벌**, 출처 배지는 **공식 / 팬덤**으로 표시한다. 팬덤은 팬들 사이에서 자연스럽게 생겨난 응원법을 뜻한다.
[기존 계약](https://github.com/goldmayo/oioi-bwg/blob/bb3396b21ed2b5399aebb78e236764e56ee92e72/docs/migration/DOMAIN_SPECIFICATION.md#8-artist--song--cheerguide)의
모드 용어와 초기 적용 범위를 개정한다. 구현/DB 적용 완료 선언은 아니다.

- Song·mode별 Guide는 최대 하나다. 공식과 팬덤을 같은 mode의 병렬 판본으로 제공하지 않는다.
- P07은 데이터·공개 조회/선택·수동 이관과 기존 writer의 최소 호환만 다룬다. 새 관리자 편집·초안 저장·공개/중단·복원 UI/API는 P07 이후다.
- 기존 ADMIN/MFA 편집 경로는 유지한다. 이관된 Song의 기존 가사 저장은 명시적으로 연결한 guide 하나에만 같은 transaction으로 즉시 반영한다.
- 이관/호환 저장의 내용 snapshot과 공개 조치는 불변이다. 버전 검사 실패는 전체 rollback하며 다른 관리자의 입력을 덮어쓰지 않는다.
- 공개 조치가 PUBLISH인 내용만 Song/Album visibility를 적용해 제공한다. 공개 중단 뒤 과거 Song.lyrics를 다시 노출하지 않는다.
- 공식은 원본 링크가 필수고 팬덤은 선택이다. 타이밍 기준 재생 영상과 선택적인 응원법 안내 영상은 구분한다.
- 이력이 있는 guide 및 부모 콘텐츠의 물리 삭제는 제한하고 숨김을 사용한다. 작성/공개 주체는 소유자가 아니며 Account tombstone과 참조를 유지한다.
- 2026-11-02 사용자 확정: 내용 snapshot과 공개 조치가 모두 없는 Guide만 기존 ACTIVE ADMIN·MFA·Origin 검증을 거쳐 실제 삭제할 수 있다. 서버는 삭제 시점의 이력을 다시 확인하며 동시 저장된 이력도 보존한다. 공개 중단은 이력 제거가 아니므로 삭제 자격을 만들지 않는다.
- 2026-11-02 사용자 확정: 신규 응원법은 비공개 작업본으로 생성한다. 기존 ACTIVE ADMIN·MFA·Origin 경계에서 선택한 Song의 가사·기준 영상을 서버가 읽고 Guide와 첫 불변 snapshot을 함께 저장한다. 공개 조치는 만들지 않고 기존 즉시 공개 writer 대상으로 지정하지 않는다. 신규 snapshot에도 위 이력 삭제 보호를 적용한다. 공개는 슈퍼관리자 승인 후에만 허용하며, 슈퍼 역할·승인 실행은 P12 계약·구현 전까지 제공하지 않는다.
- 2026-11-02 P11 독립 편집 기반: 저장한 비공개 작업본은 Guide의 `workingSnapshotId`로 명시하며 현재 공개 조치와 분리한다. 새 비공개 생성은 첫 snapshot을 작업본으로 연결한다. 기존 공개본과 이력은 재분류하거나 변경하지 않는다. 별도 작업본이 있는 Guide는 호환 편집기의 즉시 공개 저장을 거절해 작업본을 덮어쓰거나 승인 경로를 우회하지 않는다. 작업본 포인터는 같은 Guide의 불변 snapshot만 참조한다.
- P11 독립 내용 편집은 Guide ID와 충돌 버전을 기준으로 한다. 작업본 포인터를 우선 읽고 없으면 현재 공개 조치의 snapshot을 초기값으로 사용한다. 포인터·공개 조치가 없는 이전 비공개 데이터는 마지막 snapshot을 초기값으로 읽으며 승인으로 간주하지 않는다. 저장은 같은 Song 잠금 아래 CAS·새 불변 snapshot·작업본 포인터만 atomic하게 변경한다. Song 가사·기준 영상·모드·출처·공개 조치는 이 내용 저장으로 변경하지 않으며 충돌을 최신 버전 자동 재시도로 덮어쓰지 않는다.

P07 snapshot/publication은 §10의 상태를 가진 Revision과 구분한다. APPROVED로 임의 간주하지 않는다.
§8.3의 OFFICIAL_LOCKED와 §9~13·관련 권한/토론/검토 테스트는 후속 기여 workflow의 계약으로 유지한다.
초안/공개 분리 UX가 없는 기존 편집기의 즉시 반영을 초안 저장으로 표현하지 않는다. 일반 USER 쓰기와 REVIEWER 기능은 이번에 열지 않는다.
출처의 세부 표시 원칙은 [서비스 철학](../PHILOSOPHY.md#2-용어와-출처-표시), 테이블·전환·동시성은 [설계 §5](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/DESIGN.md#5-cheerguide)가 소유한다.

## 8.1 Song

Song은 응원법과 Waveform, 공연 컨텍스트의 기준 엔티티다.

Song의 내부 및 domain identity는 `id`다. `slug`는 공개 `/songs/{slug}` 주소에 사용하는 nullable
식별자이며, non-null 값은 모든 Song에서 전역 고유하다. Legacy null은 유지할 수 있고 null에서 최초
slug 지정은 허용하지만, 한 번 지정한 non-null slug는 변경할 수 없다. Title 변경과 Album 이동은 slug를
바꾸지 않고 허용한다. 현재와 미래 domain은 Song을 `id`로 참조하며 slug를 FK 또는 domain identity로
사용하지 않는다.

주요 속성:
- id
- artistId
- title
- releaseAt
- youtubeUrl nullable
- metadata

---

## 8.2 CheerGuide Mode

```text
CONCERT
FESTIVAL
```

한 Song + Mode 조합은 최대 하나의 CheerGuide를 가진다.

```text
UNIQUE(songId, mode)
```

---

## 8.3 CONCERT Mode

대상:
- 콘서트
- 음악방송
- 시상식
- 팬덤 중심 공연

목적:
- 공식/팬덤 정식 응원법 제공

공식 응원법이 확인되면:

```text
CONCERT Guide
→ OFFICIAL_LOCKED
```

의미:
- 일반 USER의 변경 제안 금지 또는 운영정책상 제한
- 공식 출처가 변경되면 ADMIN만 다음 Revision 생성 가능
- 과거 승인 Revision은 immutable

공식 Guide 자체가 영구 고정되는 것은 아니다.

---

## 8.4 FESTIVAL Mode

대상:
- 페스티벌
- 대학축제
- 일반 관객 비중이 높은 공연

목적:
- 일반 관객도 따라하기 쉬운 간결한 응원법

정책:
- USER Contribution 허용
- Discussion 허용
- Revision workflow 적용
- 지속 개선 가능

---

# 9. Contribution

## CONTRIB-001. Contribution과 Revision은 분리한다

Contribution은 **사용자 변경 제안**, Revision은 **여러 제안을 통합할 수 있는 작업본/승인본**이다.

```text
Contribution A ─┐
Contribution B ─┼─> Revision #7
Contribution C ─┘
```

따라서 Revision은 한 사용자의 소유물이 아니다.

---

## CONTRIB-002. Contributor Profile

사용자 프로필에는 다음 정보를 노출할 수 있다.

예:
- 승인된 Contribution 수
- 참여한 Revision 수
- 생성한 Thread 수
- 해결에 기여한 Thread 수
- 최근 기여 내역

등급/레벨/신뢰 점수는 두지 않는다.

```text
금지
Lv. 12 Contributor
Gold Reviewer
신뢰도 843점
```

Role 이외의 사용자 계층화는 만들지 않는다.

---

# 10. Revision

## 10.1 Revision State

```text
DRAFT
  ↓
UNDER_REVIEW
  ↓
 ┌─────────────┐
APPROVED      REJECTED
```

`APPROVED`는 immutable terminal state다.

`REJECTED`도 이력 보존 대상이다.

---

## 10.2 Active Revision Constraint

동일한 `CheerGuide`에는 동시에 활성 작업 Revision이 최대 1개만 존재한다.

활성 작업 Revision:
- DRAFT
- UNDER_REVIEW

```text
CheerGuide
├─ v1 APPROVED
├─ v2 APPROVED
└─ v3 UNDER_REVIEW  // active는 이것 하나
```

이 규칙은 여러 Draft branch의 merge 문제를 방지한다.

---

## 10.3 Revision Approval

Revision 최종 APPROVE / REJECT는 ADMIN만 가능하다.

승인 시:

1. Revision 상태 잠금
2. 현재 상태 검증
3. OPEN Thread 조회
4. Carry-over 대상 확정
5. 현재 Revision의 Discussion freeze
6. Carry-over Thread 종료
7. 필요 시 Next Revision DRAFT 생성
8. Forked Thread 생성
9. 현재 Revision APPROVED
10. current Revision pointer 갱신
11. Notification 생성
12. AuditLog 기록
13. Commit

이 작업은 transaction boundary로 취급해야 한다.

---

## 10.4 Approval Concurrency Invariant

승인 직전/동시에 새 Thread가 생성되어 승인된 Revision에 OPEN Thread가 남아서는 안 된다.

Thread 생성 조건:

```text
revision.status in (DRAFT, UNDER_REVIEW)
AND revision is not locked for approval
```

---

# 11. Discussion

## 11.1 Structure

```text
CheerGuideRevision
└─ DiscussionThread 1:N
   └─ DiscussionComment 1:N
```

Thread는 하나의 독립적인 논점이다.

예:
- "2절 38초 응원 타이밍이 맞는가?"
- "마지막 후렴 멤버 이름 순서 수정 필요"
- "FESTIVAL 버전에서 박수 4회를 2회로 줄일지"

---

## 11.2 Thread 삭제

Thread는 사용자 또는 작성자가 삭제할 수 없다.

이유:
- Revision review record의 일부
- 판단 근거 보존
- Revision 승인 history와 연결

운영상 숨김이 필요하면 moderation action으로 처리하고 AuditLog를 남긴다.

---

## 11.3 Thread State

```text
OPEN
CLOSED
```

종료 의미는 별도 resolution으로 표현한다.

```text
RESOLVED
REJECTED
CARRIED_OVER
CLOSED_WITHOUT_CARRYOVER
```

`CLOSED_BY_REVISION_APPROVAL` 같은 상태 폭증을 피한다.

---

## 11.4 Thread 수정

- 작성 후 10분 이내 제목/본문 수정 가능
- 수정 시 `editedAt` 표시
- 10분 이후 수정 불가
- Revision freeze 후 수정 불가

---

# 12. Flat Comment Policy

## 12.1 Rendering

댓글은 항상 시간순 flat list로 렌더링한다.

Reddit식 nested tree를 렌더링하지 않는다.

```text
AAA  01:00
이 구간 12초 아닌가요?

BBB  01:03
@AAA 공식 영상은 13초 같습니다.

CCC  01:05
@BBB 12.8초네요.
```

---

## 12.2 Reply Reference

DB에는 optional `replyToCommentId`를 둘 수 있다.

목적:
- 어떤 댓글에 대한 답인지 보존
- 원댓글 이동
- 답글 알림
- 닉네임 변경과 무관한 reply 관계 유지

제약:
- replyToCommentId는 동일 Thread의 Comment만 참조 가능
- UI는 여전히 flat rendering

---

## 12.3 Structured Mention

`@nickname` 문자열만을 identity로 사용하지 않는다.

```text
CommentMention
- commentId
- mentionedAccountId
```

멘션 표시 문자열과 실제 Account reference를 분리한다.

---

## 12.4 Comment 수정/삭제

수정:
- 작성 후 5분 이내
- `editedAt` 표시
- 이후 수정 불가

삭제:
- Revision이 review 중이면 작성자가 soft delete 가능
- 삭제된 댓글은 placeholder로 유지
- Revision freeze 후에는 작성자도 삭제 불가

```text
[삭제된 댓글입니다.]
```

---

# 13. Carry-over Workflow

## CARRY-001. Move 금지, Fork 사용

잘못된 방식:

```text
Thread #11
revisionId = v3
↓
revisionId = v4
```

금지.

권장:

```text
v3 Thread #11
status = CLOSED
resolution = CARRIED_OVER

v4 Thread #21
carriedFromThreadId = #11
status = OPEN
```

---

## CARRY-002. 댓글은 복사하지 않는다

새 Thread에는 과거 댓글을 복제하지 않는다.

UI에서 이전 Thread로 링크한다.

```text
이전 Revision에서 이어진 논의입니다.
[이전 토론 보기]
```

---

## CARRY-003. Next Revision 자동 생성

Revision 승인 시 carry-over 대상 Thread가 1개 이상이면 다음 DRAFT Revision을 자동 생성한다.

```text
v3 APPROVED
OPEN carry-over 2개
↓
v4 DRAFT 자동 생성
├─ Thread #21
└─ Thread #22
```

carry-over가 0개면 다음 Revision을 자동 생성하지 않는다.

---

# 14. Performance Schedule

## 14.1 PerformanceType

초기 enum:

```text
CONCERT
MUSIC_SHOW
AWARD_SHOW
FESTIVAL
UNIVERSITY_FESTIVAL
ETC
```

---

## 14.2 Recommended GuideMode

기본 매핑:

| PerformanceType | Default GuideMode |
|---|---|
| CONCERT | CONCERT |
| MUSIC_SHOW | CONCERT |
| AWARD_SHOW | CONCERT |
| FESTIVAL | FESTIVAL |
| UNIVERSITY_FESTIVAL | FESTIVAL |
| ETC | ADMIN 선택 |

ADMIN은 schedule별로 recommendedGuideMode를 override할 수 있다.

---

## 14.3 Today Schedule Banner

오늘 일정이 있으면 사이트 상단 배너를 제공한다.

예:

```text
오늘 QWER 대학축제 일정이 있습니다.
[FESTIVAL 응원법 보기]
```

시간 저장:
- DB: UTC
- 사용자 표시: 사용자 timezone
- 한국 중심 기본 표시: Asia/Seoul

---

# 15. Notification

## 15.1 MVP Channel

2026-10-27 사용자 결정으로 Console은 **인앱 내역과 FCM foreground/background push**를 제공한다.
기존 인앱 우선·push 후속 범위를 대체한다. 공개 Web은 비로그인 조회를 유지한다.

- 알림 내역·읽음 상태의 SSOT는 PostgreSQL이다. FCM 접수·표시·토스트 닫기는 읽음이 아니다.
- 항목 선택 또는 명시적 모두 읽음으로만 읽음 처리한다. 알림함 열기는 읽음으로 처리하지 않는다.
- 푸시는 사용자 동작으로 허용받는다. 거부·미지원·유실 시 진입/화면 복귀/알림함 열기 때 재조회하며 주기적 browser polling은 하지 않는다.
- 첫 producer는 WaveformJob의 SUCCEEDED/최종 FAILED다. 같은 active Job을 재사용한 요청자를 포함해 결과 확정 시 알림 조회 자격이 있는 요청자별로 한 건을 저장한다.
- 결과·terminal 상태·알림·기기별 발송 대기와 아래 조건에 해당하는 큐 작업은 같은 트랜잭션에 저장한다. 커밋 후의 발송 장애는 작업 결과를 되돌리지 않는다.
- 푸시 등록은 현재 ACTIVE ADMIN/MFA에 귀속한다. 계정 전환·회수 후 이전 계정의 발송을 금지하며 여러 기기는 독립 처리한다.
- 푸시는 일반 안내와 알림 식별자만 포함한다. 대상 접근은 Console의 현재 인가로 다시 판단한다.
- 발송 재시도·FCM TTL은 알림 생성부터 24시간이다. 알림 내역은 v1에서 자동 삭제하지 않는다. 이메일은 후속이다.

2027-01-02 · [#576](https://github.com/goldmayo/oioi-bwg/issues/576). 요청 이력과 알림 수신 자격을 구분한다.
생성과 푸시 제출 직전에 활성 관리자 계정과 MFA를 확인한다. Better Auth에서는 지정 조직의 최초 슈퍼관리자 등록·현재 역할·이메일과 인증기 검증을 요구한다.
Auth.js에서는 전환 계정을 제외한다. 인증 중단 시에는 새 알림을 만들거나 발송하지 않는다.
위임 Operator의 등록 결과와 감사 증거는 보존한다. 기존 알림은 권한 회수로 삭제하지 않으며 모든 조회·읽음에 현재 계정과 권한을 적용한다.
인앱에는 현재 곡명을 조회해 표시한다. 곡 삭제 후에는 이전 곡명을 보존하지 않고 작업 정보 부재와 당시 결과를 표시한다.

### 기기별 발송과 복구

2026-12-27 · [#545](https://github.com/goldmayo/oioi-bwg/issues/545). 푸시를 켠 경우 새로 저장한 기기별
발송 대기 한 건당 작업 하나를 등록한다. 업무 저장 시 최초 작업 ID는 발송 ID와 같고 입력에는 `deliveryId`만 둔다.
알림이 중복되거나 유효한 기기가 없으면 작업을 만들지 않는다. 등록 실패나 일부 누락 시 업무 전체를
롤백한다. 푸시를 꺼도 인앱 알림과 유효한 기기의 발송 대기는 보존하고 큐에 접근하지 않는다.
큐 등록은 FCM 접수 증거가 아니다. [설치 및 전환 조건](../architecture/12-deployment-migration-runbook.md#152-console-작업-큐-설치)을 따른다.

2026-12-27 · [#546](https://github.com/goldmayo/oioi-bwg/issues/546). pg-boss는 작업 선점·예약·중단 복구를,
기기별 발송 기록은 수신 자격·제출 시도·접수 여부와 다음 제출을 허용할 시각을 관리한다.
인계와 후속 예약은 별도 작업 ID를 사용할 수 있다. 발송 ID로 대조하고 작업 완료만으로 접수를 추정하지 않는다.
구 발송기의 임대가 남은 대기 건(임대 만료 포함)과 기존 `NETWORK`·`AUTHENTICATION` 대기는 제출 여부를
구분하지 못하므로 결과 불명으로 보존한다. 새 워커는 제출 전 토큰 획득 실패만 `TOKEN_UNAVAILABLE`로 재예약한다.

2026-12-27 · [#544](https://github.com/goldmayo/oioi-bwg/issues/544). 푸시는 중복 제출을 줄이기 위해
결과를 알 수 없는 경우 자동 재제출을 중단한다. 인앱 알림과 읽음 상태는 발송 결과와 독립적이다.

| 상태 | 판정 근거와 다음 행동 |
| --- | --- |
| `PENDING` | 제출 전이거나 재시도가 허용된 건이다. 토큰 획득 실패, 명시적인 429·500·503 거절은 지수 백오프와 무작위 지연을 적용한다. 최소 10초(429는 60초)를 기다리며 유효한 Retry-After가 더 길면 그 값을 따른다. 다음 시도가 만료 시각 이상이면 중단한다. |
| `OUTCOME_UNKNOWN` | 외부 요청 직전 시도 번호와 수신 자격을 다시 확인하면서 자동 재제출을 차단한다. 제출 중에는 같은 시도만 결과를 기록한다. 응답 유실, 시간 초과, 502·504 등 불확실한 응답과 기록 전 중단은 이 상태를 유지한다. |
| `ACCEPTED` | FCM 2xx와 접수 시각이 확인됐다. 응답 본문 정리 실패는 접수를 취소하지 않는다. |
| `DISCARDED` | 수신 자격 상실, 만료, 명시적 영구 거절 또는 재시도 기한 초과다. 제출 후 401·403은 재시도하지 않는다. 404에서 기기 등록 해제 근거가 있을 때만 같은 연결 버전을 해제한다. |

외부 호출은 DB 트랜잭션 밖에서 수행한다. 결과 저장이 실패하면 같은 시도의 조건부 저장만 한 번 더 한다.
저장 응답만 유실된 경우 이미 확정한 결과를 덮어쓰지 않는다. 제출 직전 차단 기록과 실제 호출 사이에
중단되면 푸시가 빠질 수 있다. 결과 불명은 접수나 거절로 추정하지 않으며 인앱 알림으로 결과를 확인한다.
거절 분류는 [FCM 오류 코드](https://firebase.google.com/docs/cloud-messaging/error-codes)와
[재시도 안내](https://firebase.google.com/docs/cloud-messaging/scale-fcm#errors)를 따른다.

---

## 15.2 Notification Types

현재 Console 구현 대상:

```text
WAVEFORM_SUCCEEDED
WAVEFORM_FAILED
```

이후 producer가 필요한 시점에 추가할 후보:

```text
REVISION_REVIEW_REQUESTED
REVISION_APPROVED
REVISION_REJECTED

THREAD_COMMENTED
COMMENT_MENTIONED
THREAD_RESOLVED
THREAD_REJECTED
THREAD_CARRIED_OVER

REPORT_RESOLVED
SANCTION_APPLIED
```

---

## 15.3 Recipient Policy

예:

### Contribution / Revision review 요청
수신:
- REVIEWER
- ADMIN

### Revision 승인
수신:
- 관련 Contribution 제안자
- 해당 Revision의 Thread 작성자

### Thread Comment
기본:
- Thread 작성자

### Mention
수신:
- mentionedAccountId

동일 event가 동일 사용자에게 여러 조건으로 알림을 만들 경우 중복 생성하지 않는다.

---

# 16. Report

## 16.1 Report Target

초기 대상:

```text
PROFILE
CHEER_GUIDE
REVISION
DISCUSSION_THREAD
DISCUSSION_COMMENT
```

Account 자체 신고보다 구체적인 콘텐츠/행위 신고를 우선한다.

---

## 16.2 Report Reason

```text
SPAM
ABUSE
FALSE_INFORMATION
IMPERSONATION
INAPPROPRIATE_CONTENT
COPYRIGHT
PRIVACY
OTHER
```

`OTHER`는 상세 설명 필수.

---

## 16.3 Duplicate Report

동일 Account가 동일 target에 중복 신고할 수 없다.

개념적 unique:

```text
UNIQUE(reporterAccountId, targetType, targetId)
```

---

## 16.4 Automatic Sanction 금지

신고 수만으로 자동 숨김/자동 제재하지 않는다.

```text
Report
↓
ADMIN review
├─ DISMISSED
└─ ACTIONED
   ↓
Sanction optional
```

---

## 16.5 Moderation Evidence

신고된 콘텐츠가 사용자의 soft delete로 사라져 운영자가 원문을 검토하지 못하는 상황을 방지해야 한다.

Report 생성 시 최소한의 moderation snapshot/evidence를 보존한다.

예:
- target content snapshot
- target author accountId
- target revision/thread reference
- createdAt

이 snapshot은 일반 사용자 화면이 아니라 moderation 목적에만 사용한다.

---

# 17. Sanction

## 17.1 Types

```text
CONTRIBUTION_SUSPENSION
DISCUSSION_SUSPENSION
ACCOUNT_SUSPENSION
```

---

## 17.2 Semantics

### CONTRIBUTION_SUSPENSION
- 조회 O
- Thread/Comment 정책상 허용
- Contribution 생성 X

### DISCUSSION_SUSPENSION
- 조회 O
- Contribution 정책상 허용
- Thread/Comment 생성 X

### ACCOUNT_SUSPENSION
- 로그인 X
- 기존 Session 즉시 revoke

---

## 17.3 Duration

DB에는 preset enum이 아니라 timestamp를 저장한다.

```text
startsAt
endsAt nullable
```

UI preset 예:
- 1일
- 3일
- 7일
- 30일
- 영구
- 직접 지정

`endsAt = null`은 indefinite suspension.

---

# 18. Audit

## 18.1 Audit 대상

필수:
- Revision APPROVE
- Revision REJECT
- Thread 운영 조치
- Carry-over 결정
- Report DISMISS/ACTION
- Sanction CREATE/REVOKE
- Role 변경
- Account 관리자 정지
- CONCERT official lock 관련 조치
- Waveform source 관리 주요 행위

---

## 18.2 Audit Immutability

AuditLog는 application-level immutable이다.

일반 운영 API로 update/delete를 제공하지 않는다.

주요 필드:

```text
actorAccountId
action
targetType
targetId
reason
metadata
createdAt
```

PII를 metadata에 불필요하게 복제하지 않는다.

보존기간은 운영/법적 요구를 반영해 별도 확정하되 장기 보존을 기본 가정으로 한다.

---

## 18.3 Console 감사 매트릭스

2026-12-26 [#527](https://github.com/goldmayo/oioi-bwg/issues/527)에서 채택한 기준이다.
[#528 조사](https://github.com/goldmayo/oioi-bwg/issues/528)는 당시 구현과 검증 범위를 설명한다.
§18.1의 초기 모델을 근거로 공동 편집·승인 절차나 새 권한을 도입하지 않는다.

### 기록 원칙

- **재사용**은 기존 이력을 조회 시 연결한다. **보완**은 기존 기록으로 확인할 수 없는 사실만 추가한다.
  **신규**는 독립된 증거가 필요한 행동이다. 같은 변경을 API와 서비스 양쪽에서 중복 기록하지 않는다.
- 서버는 조직 범위, 발생 시각, 수행 주체 종류와 확인된 내부 식별자, 행동, 대상 종류와 필요한 ID,
  수행 경로와 결과를 판단한다. 호스트 운영자·관리자·자동 작업을 구별한다. 결과가 분명한 기존 성공 기록에는
  같은 값을 다시 쓰지 않는다. 과거에 구분하지 않았던 행동·주체는 추정하지 않는다.
- 요청 ID와 정형 사유 코드는 필요한 경우만 허용한다. 행동별 상세 정보는 상수와 엄격한 Zod 계약으로 제한한다.
  역할의 위임 권한 목록과 감사 행동을 구별한다. ID도 보호 대상이다.
- 비밀번호·해시·OTP·인증기 비밀·쿠키·토큰·링크·이메일·이메일 해시·실명·전화번호·IP·User-Agent,
  검색어·자유 입력 사유·전체 URL·HTTP 원문·전체 DTO·SQL·스택·이미지·가사 및 노트 본문을 감사 기록에 넣지 않는다.
  진단 로그와 오류 전송에는 각각의 정제 규칙을 적용한다.

### 관리자와 인증

| 업무 | 처리 | 최소 근거 |
| --- | --- | --- |
| 최초 등록, 초대·취소 | 재사용 | 조직·수행자와 대상 계정 또는 초대 ID, 역할. 최초 지정 재시도에 쓰는 증거를 보존한다. |
| 재발송·수락 | 보완 | 최초 발급과 재발송을 구별한다. 초대 ID로 초대자·수락 계정·역할을 연결한다. 과거 수락 행의 수행자 필드는 초대자를 가리킬 수 있다. |
| 역할 생성·수정·삭제 | 재사용·보완 | 역할 ID와 기존 권한 구성으로 변경분을 찾는다. 확인할 수 없는 차이만 보완한다. |
| 역할 배정·교체·회수 | 재사용·보완 | 대상 계정과 이전·이후 역할 식별자. 회수한 역할과 기존 연결 회수 근거를 연결한다. |
| 정지·해제, 허용된 MFA 강제 초기화, 일괄 세션 회수 | 신규 | 수행자, 대상 계정 또는 범위, 상태 전이·원인 코드, 일괄 처리 건수. 마지막 슈퍼 보호를 유지한다. |
| MFA 복구 발급·완료 | 재사용 | 복구 요청 ID로 호스트 운영자 UID, 대상 계정과 완료 주체를 연결한다. 전달 실패와 증명 폐기는 발급 사실과 구분한다. |

### 콘텐츠와 작업 도구

| 업무 | 처리 | 최소 근거 |
| --- | --- | --- |
| 곡·앨범 생성·수정·삭제 | 신규 | 대상 ID, 필요한 상위 ID, 변경 필드명. 공개 상태는 전후 값, 삭제는 연관 처리 건수만 추가한다. |
| 앨범·홈 이미지 업로드 | 신규 | 자산 식별자, 형식과 크기. 원본 파일명·공개 주소는 제외한다. 업로드와 실제 콘텐츠 저장을 구분한다. |
| 캐러셀 초안 저장 | 신규 | 버전, 변경 항목 ID와 종류. 이미지 교체 시 이전·이후 자산 ID를 쓴다. 재정렬 등 한 번의 저장은 한 건이다. |
| 캐러셀 공개·숨김 | 신규 | 행동과 대상 버전, 공개한 항목 수. 공개 시각만으로 숨김 여부를 판정하지 않는다. |
| 응원법 생성·저장, 기존 공개 처리 | 재사용 | 기존 스냅샷·공개 이력의 버전과 작성·처리 주체를 사용한다. 작업본 저장을 공개로 표시하지 않는다. |
| 빈 응원법 삭제·일괄 이관 | 신규·보완 | 삭제는 응원법과 곡 ID, 이관은 작업 ID·실행 주체·건수. 이관 지정 계정을 원저자로 간주하지 않는다. |
| Operator 승인·교환·해제·강제 회수 | 신규 | 승인 계정과 비밀이 아닌 연결 식별자, 결과·회수 원인. 세션 삭제 뒤 필요한 근거를 구분한다. |
| 파형 등록·교체 | 보완 | Job ID와 실제 등록 주체, Console·Operator·자동 작업 경로, 교체 여부. 공동 요청자를 등록자로 추정하지 않는다. |
| 파형 결과·알림 전달 | 재사용 | 작업 상태·실패 코드와 기존 전달 기록을 사용한다. 푸시 접수 증거는 `ACCEPTED`와 `accepted_at`이 모두 있을 때만 표시한다. 기기 수신과 읽음은 추정하지 않는다. |

### 접근과 실패 처리

- 관리 목록은 관리자와 초대를 합친 마스킹 응답 한 건에 조회 주체·대상 종류·반환 건수와 가림 여부만 남긴다.
  감사 이력 조회는 §4.5에 따라 슈퍼 전용이며 조회 범위와 건수를 남긴다. 조회된 사람의 목록은 기록하지 않는다.
  서버 응답을 사람의 실제 열람으로 판정하지 않는다. 자동 재조회·재시도와 직접 조회를 구분하고 기록 자체로 재조회를 유발하지 않는다.
  조회 유형은 클라이언트가 보낸 참고 정보로만 사용한다. 응답 검증 후 기록하며 브라우저 수신 여부는 보장하지 않는다.
  [#536](https://github.com/goldmayo/oioi-bwg/issues/536)에서 마스킹해도 계정 식별자와 권한이 남는 점을 고려해
  관리 목록과 감사 조회 모두 기록에 실패하면 응답을 차단하기로 했다. 목록 제공을 권한 회수나 복구의 선행 조건으로 두지 않는다.
- 로그인 성공은 확인된 계정·인증 방식, 반복 인증 제한은 제한 종류, 민감 업무 거절은 확인된 주체·업무 종류·거절 코드만 기록한다.
  일반 로그인·MFA 실패와 401은 정제된 진단 경로를 쓴다. 로그아웃·자연 만료, 본인 정보와 일반 콘텐츠·집계 조회,
  편집기 조작·미리보기·파형 조회와 동일 결과 재사용은 별도 감사 대상에서 제외한다.
- 실제 변경이 없는 요청에 성공 이력을 만들지 않는다. 필수 DB 변경과 감사 기록은 한 트랜잭션에서 함께 성공하거나 취소한다.
  거절 기록은 취소된 변경과 분리한다. 메일·외부 저장은 요청과 제출 결과를 구별하고 결과가 불명확하면 대조한다.
  신원을 확인하지 못한 요청이나 출처 검증 실패를 특정 계정의 업무 거절로 기록하지 않는다.
  거절·반복 제한의 기록 실패는 정제된 경고로 남기고 원래 거절을 유지한다.
  외부 제출을 실수신으로 표시하거나 DB 롤백으로 외부 작업까지 취소됐다고 가정하지 않는다.
- 향후 개인정보 원문 열람·추출이 별도로 허용될 경우 대상 또는 범위와 건수, 항목 종류와 목적 코드만 남기고
  기록에 실패하면 제공을 차단한다. 개인정보 변경·삭제는 대상과 항목 종류만 남긴다. 이 조항은 해당 기능이나 권한을 부여하지 않는다.
- 자료별 보존·파기는 [남은 결정](../blueprints/console/AUDIT-PRIVACY.md)을 따른다.
  Console 감사에는 §18.2의 장기 보존 가정이나 §19의 IP 수집·기간 예시를 자동 적용하지 않는다.

---

# 19. Security Event

예:

```text
LOGIN_SUCCESS
LOGIN_FAILURE
PASSWORD_CHANGED
PASSWORD_RESET
EMAIL_CHANGED
OAUTH_LINKED
OAUTH_UNLINKED
ACCOUNT_SUSPENDED
```

IP는 보안상 필요한 event에만 저장한다.

정책:
- Rate limit counter: PostgreSQL 원자 counter
- Rate limit counter는 Email/IP scope와 window를 포함하며 만료된 window는 정리 대상이다.
- Security event IP: 30~90일 범위 초기 가정
- Account row의 `lastLoginIp` 같은 영구 PII 컬럼은 지양

---

# 20. Waveform & Cue Editor

## 20.1 목적

응원법의 시간축 위치를 시각적으로 찾고 Cue를 생성/수정하기 위한 도구다.

ADMIN 전용 도구가 아니라 일반 USER의 Contribution 편집 UX에도 활용한다.

---

## 20.2 Source Policy

Production 기준:

### 다운로드 가능한 정식 음원 파일이 있는 경우
- 정식 확보 파일을 transient analysis source로 사용
- 분석 후 원본 파일 영구 저장 금지
- Waveform JSON만 저장

### 디지털 싱글 등 다운로드 가능한 음원 source가 없는 경우
- Waveform 없이 응원법 기능 제공
- Cue timestamp 기반 편집은 유지

### YouTube 입력 (2026-10-28 개정)

사용자의 링크 기반 파형 생성 재설계 요청으로 이전의 일괄 금지를 조건부 허용으로 개정한다.
iframe 재생/참조는 유지하며, 아래 조건을 충족한 단일 videoId만 서버 분석 source로 사용할 수 있다.

- 운영자가 실제 입력의 확보 경로·이용조건/권리 근거·서버 fetch/변환 허용 범위·기간을 확인하고 보호된 배포 설정의 허용 목록에 등록한다. 사용자 링크 제출만으로 승인하지 않는다.
- 허용 목록은 기본 빈 값이다. Queue/HTTP 입력으로 권한·cookie·임의 URL·실행 옵션을 전달하지 않는다. 미확인 입력은 fetch 전에 거절한다.
- 공식 yt-dlp CLI를 Rust가 제한된 일회성 컨테이너에서 실행한다. 음원·PCM은 pipe/tmpfs만 사용하고 JSON만 영속화한다. 재전달 시에도 같은 승인 범위에서 입력을 다시 공급한다.
- 실제 허용 입력의 ARM64 자원·추출 성공·초반/중간/후반 시간축, 외부 통신 격리와 운영 변경 승인을 확인한 뒤 활성화한다. 확인 전에는 외부 영상 추출을 실행하지 않는다.

추출기 선택의 근거는 지원 기능과 유지보수 범위다. §20.3의 Rust 중계 비교는 yt-dlp 대비 native Rust 추출기의 자원 우위 근거가 아니다.

> 정식 구매 파일의 서버 분석 가능 범위는 출시 전 이용조건/권리 범위를 최종 검토해야 한다.

---

### 로컬 분석·관리자 JSON 등록 (2026-10-31 개정)

사용자 결정으로 P08의 기본 경로를 **관리자 로컬 분석 → JSON 파일 → Console 업로드 → PostgreSQL**로 전환한다. 서버가 YouTube 음원을 fetch하지 않으며 Object Storage를 중간 저장소로 쓰지 않는다. 기존 서버 분석 경로는 전환 후 폐기 대상이며 자동 재시작하지 않는다.

- 관리자는 이용 범위를 확인한 입력만 기존 Rust/yt-dlp/ffmpeg/BBC 분석기로 로컬 처리한다. 로컬 실행도 음원·PCM을 pipe/tmpfs에서만 처리하고 JSON만 파일로 내보낸다. 분석기에 앱 DB·인증·클라우드 credential을 제공하지 않는다.
- 업로드는 현재 ADMIN/MFA와 동일 Origin을 요구한다. 기존 WaveformData 계약 전체(source·generationVersion 포함)를 4MiB/1시간/180,000 bucket 한도로 검사하고, Song 잠금 안에서 현재 youtubeId와 source.id를 대조한다. 이 식별자 일치는 실제 음원 출처나 시간축의 증명이 아니므로 관리자가 영상과 anchor를 확인한다.
- 같은 song/video의 활성 Job이 있으면 관리자 등록으로 그 Job을 완료하며 기존 요청자와 업로더에게 알린다. 새 attempt 식별자로 이전 Runner 결과를 무효화한다. 활성 Job이 없으면 새 성공 Job을 만든다. Queue enqueue는 하지 않는다.
- 현재 정상 JSON과 동일한 동시·재업로드는 기존 성공 Job을 반환하고 JSON·알림을 중복 생성하지 않는다. 다른 정상 JSON의 등록은 새 결과로 교체한다. 검증·source·transaction 실패는 직전 JSON과 Cue를 보존한다.
- 결과·성공 Job·요청자·알림·기기 발송 대기는 기존 transaction을 재사용한다. JSON 등록은 가사·Cue 시각·공개 스냅샷을 자동 변경하지 않는다. §20.4.1의 source/attempt/terminal 불변성을 유지한다.

### 로컬 operator 연결 (2026-10-31 추가)

사용자는 곡 등록·LRC·응원법 편집·검수·공개를 Console에 유지하고, 별도 로컬 Rust CLI에는
기존 곡의 파형 생성·일괄 등록만 맡긴다. CLI 등록은 기존 ADMIN/MFA를 브라우저에서 확인한
제한된 연결로 인증하며 상세 수명·회수·권한은 [Auth §4.3](../architecture/04-auth-authz-architecture.md#43-로컬-operator의-브라우저-연결-2026-10-31)을 따른다.
직접 DB credential을 배포하지 않고 기존 결과·Job·요청자 알림 transaction과 source/Cue 불변성을 유지한다.
로컬 파형 생성 자체에는 앱 인증이 필요하지 않으며 Console 조회·등록만 연결 인증을 요구한다.

## 20.3 Worker

2026-10-28 사용자 선택으로 초기 Python 가정을 Rust worker로 대체한다.
로컬 ARM64 합성 입력 비교에서 확인한 중계 메모리 절감과 전체 처리 시간을 근거로 한다.
수치·반복 조건은 [구현 PR #310](https://github.com/goldmayo/oioi-bwg/pull/310)이 소유한다.

```text
Rust Worker
├─ 승인 입력만 공식 yt-dlp CLI / EJS / Deno (§20.2)
├─ ffmpeg
├─ BBC audiowaveform peak extraction
└─ concurrency = 1
```

로컬 분석도 동시 실행 1개를 기본값으로 한다. 위 도구 체인을 재사용하며 서버 배치/Queue는 로컬 JSON 등록의 필수 구성요소가 아니다.

---

## 20.4 Waveform Data

예시:

```text
Waveform
- id
- songId
- durationMs
- bucketSizeMs
- peaksJson
- generatedAt
- generationStatus
```

원본 audio file path를 영구 데이터로 저장하지 않는다.

---

## 20.4.1 파형 Job과 알림 저장 계약 (2026-10-27)

공통 알림 연동의 준비 구현이다. §20.2의 source 이용 정책은 유지하며 다운로드·Queue/Runner·생성 HTTP API는 별도 P08 관문을 통과하기 전 활성화하지 않는다.

- Job 상태는 QUEUED/RUNNING/SUCCEEDED/FAILED다. 동일 song/video의 활성 Job은 하나이며 반복·동시 요청은 Job을 재사용하고 각 요청자를 유일하게 등록한다.
- Song → Job → requester 순서로 잠그고 terminal과 요청자 등록을 직렬화한다. 재전달의 이전 attempt 결과와 terminal 재반영은 무시한다.
- 현재 Song 참조 영상과 다른 성공 결과는 JSON을 저장하지 않고 SOURCE_CHANGED 최종 실패로 기록한다. 결과·terminal·요청자별 알림·기기 발송 대기는 하나의 transaction이다.
- 정상 JSON은 Song별 하나다. 재생성 성공으로 교체하고 실패는 직전 JSON을 보존한다. 참조 영상과 다른 과거 JSON은 현재 파형으로 사용하지 않는다. Cue는 자동 변경하지 않는다.
- BBC mono 8-bit v1/v2 JSON과 source 참조·duration·bucket metadata를 보존한다. 배열 길이·범위·min/max·bucket/duration 일치를 검증한다. 내부 결과 상한은 1시간·180,000 bucket·4MiB이며 실제 ARM64 성능/시간축 검증을 대신하지 않는다.
- 곡 삭제 시 Job/요청자/파형 JSON을 함께 삭제한다. Notification 이력은 별도로 보존하며 삭제된 결과 조회는 404다.
- 작업 요청자는 인증된 등록 경로에서 기록한다. §15에 따라 요청자 중 알림 조회 권한이 있는 계정이 수신한다. Job 상태 조회도 §4.5의 현재 관리 권한을 다시 검사한다.

## 20.5 Cue

CheerCue가 SSOT다.

```text
CheerCue
- id
- revisionId
- startMs
- endMs nullable
- type
- text
- sortOrder
```

Waveform을 재생성하더라도 기존 Cue의 `startMs/endMs`는 변경하지 않는다.

---

# 21. Business Invariants

아래 조건은 DB constraint, application validation, transaction 또는 테스트로 반드시 보호한다.

## INV-001
Account deletion이 Contribution/Revision/Discussion의 cascade delete를 유발해서는 안 된다.

## INV-002
`(OAuth provider, providerSubject)`는 하나의 Account에만 연결된다.

## INV-003
Google/Kakao OAuth 성공만으로 Account를 자동 생성하지 않는다.

## INV-004
승인된 Revision은 수정할 수 없다.

## INV-005
동일 CheerGuide에 DRAFT/UNDER_REVIEW 활성 Revision은 최대 1개다.

## INV-006
APPROVED Revision에는 새 Thread를 생성할 수 없다.

## INV-007
Revision approval 후 해당 Revision에 OPEN Thread가 남아서는 안 된다.

## INV-008
Carry-over는 기존 Thread의 revisionId 변경으로 구현하지 않는다.

## INV-009
replyToCommentId는 동일 Thread 내부 Comment만 참조한다.

## INV-010
동일 Account는 동일 Report target을 중복 신고할 수 없다.

## INV-011
신고 횟수만으로 자동 Sanction하지 않는다.

## INV-012
CONCERT OFFICIAL_LOCKED 상태의 Guide는 일반 USER Contribution으로 변경할 수 없다.

## INV-013
Waveform이 없어도 CheerGuide 조회/편집 workflow는 정상 동작해야 한다.

## INV-014
CheerGuide에 특정 사용자 owner FK를 두지 않는다.

---

# 22. Conceptual ERD

```mermaid
erDiagram
    ACCOUNT ||--|| PROFILE : has
    ACCOUNT ||--|| PASSWORD_CREDENTIAL : authenticates_with
    ACCOUNT ||--o{ OAUTH_IDENTITY : links
    ACCOUNT ||--o{ SESSION : owns
    ACCOUNT ||--o{ NOTIFICATION : receives
    ACCOUNT ||--o{ CONTRIBUTION : proposes
    ACCOUNT ||--o{ DISCUSSION_THREAD : creates
    ACCOUNT ||--o{ DISCUSSION_COMMENT : writes
    ACCOUNT ||--o{ REPORT : reports
    ACCOUNT ||--o{ SANCTION : receives
    ACCOUNT ||--o{ AUDIT_LOG : acts

    ARTIST ||--o{ SONG : releases
    ARTIST ||--o{ PERFORMANCE_SCHEDULE : performs

    SONG ||--o{ CHEER_GUIDE : has
    SONG ||--o| WAVEFORM : may_have

    CHEER_GUIDE ||--o{ CHEER_GUIDE_REVISION : versions
    CHEER_GUIDE_REVISION ||--o{ CHEER_CUE : contains
    CHEER_GUIDE_REVISION ||--o{ DISCUSSION_THREAD : discussed_by
    CHEER_GUIDE_REVISION ||--o{ REVISION_CONTRIBUTION : includes

    CONTRIBUTION ||--o{ REVISION_CONTRIBUTION : applied_to

    DISCUSSION_THREAD ||--o{ DISCUSSION_COMMENT : contains
    DISCUSSION_THREAD o|--o{ DISCUSSION_THREAD : carried_from

    DISCUSSION_COMMENT o|--o{ DISCUSSION_COMMENT : replies_to
    DISCUSSION_COMMENT ||--o{ COMMENT_MENTION : mentions
    ACCOUNT ||--o{ COMMENT_MENTION : mentioned

    PERFORMANCE_SCHEDULE }o--|| ARTIST : belongs_to
```

---

# 23. Logical Table Specification

## 23.1 account

주요 필드:
- id PK
- role
- status
- created_at
- deleted_at nullable

금지:
- password_hash 직접 저장
- OAuth provider id 직접 저장
- nickname 직접 저장
- lastLoginIp 영구 저장

Deletion:
- physical delete 지양
- tombstone 유지

---

## 23.2 profile

- account_id PK/FK
- nickname UNIQUE
- avatar_url nullable
- updated_at

Account 탈퇴 시:
- nickname 비식별 처리
- avatar_url null

---

## 23.3 password_credential

- account_id PK/FK
- email UNIQUE
- password_hash
- email_verified_at
- password_changed_at
- updated_at

---

## 23.4 oauth_identity

- id PK
- account_id FK
- provider
- provider_subject
- provider_email nullable
- created_at

Constraint:
- UNIQUE(provider, provider_subject)

---

## 23.5 artist

- id PK
- name
- metadata
- created_at

---

## 23.6 song

- id PK
- artist_id FK
- title
- release_at nullable
- youtube_url nullable
- created_at

---

## 23.7 cheer_guide

아래 §23.7~23.12는 후속 기여·검토 모델이다. P07 스키마는 §8.0에서 연결한 설계를 따른다.

- id PK
- song_id FK
- mode CONCERT | FESTIVAL
- state
- current_revision_id nullable
- created_at

Constraint:
- UNIQUE(song_id, mode)

state 예:
- ACTIVE
- OFFICIAL_LOCKED

---

## 23.8 cheer_guide_revision

- id PK
- cheer_guide_id FK
- version
- status
- source_type
- source_url nullable
- created_by_account_id nullable
- created_at
- approved_by_account_id nullable
- approved_at nullable

Constraint:
- UNIQUE(cheer_guide_id, version)
- active revision partial unique constraint 고려

---

## 23.9 contribution

- id PK
- cheer_guide_id FK
- proposed_by_account_id FK
- title
- description
- status
- created_at

Contribution deletion:
- 승인 이력과 연결된 경우 물리 삭제 금지

---

## 23.10 revision_contribution

- revision_id FK
- contribution_id FK

Composite PK 권장:
- (revision_id, contribution_id)

---

## 23.11 cheer_cue

- id PK
- revision_id FK
- start_ms
- end_ms nullable
- cue_type
- text
- sort_order

Index:
- (revision_id, start_ms)

---

## 23.12 discussion_thread

- id PK
- revision_id FK
- created_by_account_id FK
- title
- body
- status
- resolution nullable
- carried_from_thread_id nullable FK self
- created_at
- edited_at nullable
- closed_at nullable

Deletion:
- physical delete 금지

---

## 23.13 discussion_comment

- id PK
- thread_id FK
- author_account_id FK
- reply_to_comment_id nullable FK self
- content
- created_at
- edited_at nullable
- deleted_at nullable

Invariant:
- reply target must belong to same thread

---

## 23.14 comment_mention

- comment_id FK
- mentioned_account_id FK
- display_text_snapshot nullable

Composite unique:
- (comment_id, mentioned_account_id)

---

## 23.15 performance_schedule

- id PK
- artist_id FK
- title
- performance_type
- starts_at
- ends_at nullable
- venue nullable
- recommended_guide_mode
- guide_mode_overridden boolean
- created_at

Index:
- (artist_id, starts_at)
- starts_at

---

## 23.16 notification

- id PK
- recipient_account_id FK
- type
- resource_type
- resource_id
- read_at nullable
- created_at
- event_key: producer의 사건 식별자

Unique: (recipient_account_id, type, event_key). 목록은 (created_at, id) 역순 cursor다.
Index: (recipient_account_id, created_at DESC, id DESC), 미읽음 recipient partial index.

푸시 persistence는 notification과 분리한다.
- push_installation: 브라우저별 Firebase 등록 식별자·수신 계정·MFA version·binding version·활성/만료 시각. 로그아웃·계정 전환 시 해제한다.
- notification_delivery: notification/installation/binding version별 유일한 발송 기록. 재시도 가능 시각·시도 수·접수 시각과 자동 재제출을 중단한 시각(`stopped_at`)을 유지한다. 기존 중단 건의 시각은 추정해서 채우지 않는다. 임대 열은 구 버전의 인계 증거로만 남긴다.
- WaveformJob 요청자는 (job_id, account_id)로 유일하다. terminal 반영과 요청자 등록은 Job 행 잠금으로 직렬화한다.

---

## 23.17 report

- id PK
- reporter_account_id FK
- target_type
- target_id
- reason
- description nullable
- status
- evidence_snapshot
- created_at
- resolved_at nullable
- resolved_by_account_id nullable

Logical unique:
- reporter + target_type + target_id

---

## 23.18 sanction

- id PK
- account_id FK
- type
- reason
- starts_at
- ends_at nullable
- created_by_account_id FK
- revoked_at nullable
- revoked_by_account_id nullable
- created_at

---

## 23.19 audit_log

아래는 논리 모델이다. Console의 [감사 기준](#183-console-감사-매트릭스)은 기존 원장과 업무 이력에서 조회할 수 있는 값을 새 테이블에 복제하지 않는다. reason과 metadata는 행동별로 허용한 코드와 필드에 한정한다.

- id PK
- actor_account_id nullable FK
- action
- target_type
- target_id
- reason nullable
- metadata
- created_at

Application-level immutable.

---

## 23.20 waveform

- id PK
- song_id FK UNIQUE
- duration_ms
- bucket_size_ms
- peaks_json 또는 object storage reference
- generation_status
- generated_at
- updated_at

Waveform은 nullable relation.

---

# 24. Critical Workflows

## 24.1 Signup

```mermaid
sequenceDiagram
    actor U as User
    participant W as Web
    participant A as Auth
    participant M as Mail
    participant DB as Database

    U->>W: Email 입력
    W->>A: OTP 요청
    A->>M: 6자리 OTP 발송
    M-->>U: OTP
    U->>W: OTP 입력
    W->>A: OTP 검증
    A-->>W: verified
    U->>W: Password + Nickname 제출
    W->>A: Account 생성
    A->>DB: Account/Profile/Credential 생성
    A-->>U: Session 생성
```

---

## 24.2 OAuth Linking

```mermaid
sequenceDiagram
    actor U as User
    participant S as Settings
    participant O as OAuth Provider
    participant A as Auth
    participant DB as Database

    U->>S: Google/Kakao 연결
    S->>O: OAuth 시작
    O-->>A: providerSubject
    A->>DB: providerSubject 사용 여부 확인
    alt 미사용
        A->>DB: OAuthIdentity 생성
        A-->>U: 연결 성공
    else 다른 Account에 연결됨
        A-->>U: 연결 거부
    end
```

---

## 24.3 Revision Approval + Carry-over

```mermaid
sequenceDiagram
    actor A as ADMIN
    participant API
    participant DB
    participant N as Notification

    A->>API: Revision 승인
    API->>DB: Revision lock
    API->>DB: OPEN Thread 조회
    API->>DB: Carry-over 대상 CLOSE
    alt Carry-over 존재
        API->>DB: Next DRAFT Revision 생성
        API->>DB: Fork Thread 생성
    end
    API->>DB: Current Revision APPROVED
    API->>DB: AuditLog 생성
    API->>N: 관련 사용자 알림 생성
    API-->>A: 승인 완료
```

---

## 24.4 Account Deletion

```text
사용자 탈퇴 요청
↓
재인증
↓
전체 Session revoke
↓
PasswordCredential 제거
↓
OAuthIdentity 제거
↓
Profile PII 비식별화
↓
Account.status = DELETED
↓
Contribution/Revision/Thread/Comment 유지
```

---

# 25. Error / Exceptional Cases

## AUTH
- OTP expired
- OTP attempt exceeded
- Email already registered
- OAuth identity already linked to another Account
- Password reset token expired
- Suspended Account login

## REVISION
- Active Revision already exists
- Approve already approved Revision
- Concurrent Thread creation during approval
- Carry-over fork duplicate creation
- Official CONCERT Guide에 USER Contribution 시도

## DISCUSSION
- Reply target belongs to different Thread
- Frozen Revision comment attempt
- Edit grace period exceeded
- Deleted Account mention target

## REPORT
- Duplicate report
- Target already deleted
- Target unavailable but evidence snapshot exists

## WAVEFORM
- Source unavailable
- Analysis failed
- Worker timeout
- Waveform missing
- Duration mismatch detected

---

# 26. Test Scenario Catalog

## Authentication

### AUTH-T001
회원가입 OTP 성공 후 Account 생성  
**Expected:** ACTIVE Account + verified Credential 생성

### AUTH-T002
만료 OTP 검증  
**Expected:** 실패, Account 생성 없음

### AUTH-T003
Password 변경  
**Expected:** 기존 모든 Session 무효화

### AUTH-T004
연결되지 않은 Google OAuth identity로 로그인  
**Expected:** Account 자동 생성 금지

### AUTH-T005
다른 Account 소유 Google identity link 시도  
**Expected:** link 실패

### AUTH-T006
Google unlink  
**Expected:** Email/Password 로그인 유지

---

## Revision

### REV-T001
USER가 FESTIVAL Contribution 생성  
**Expected:** 성공

### REV-T002
OFFICIAL_LOCKED CONCERT Guide에 USER 변경 제안
**Expected:** 정책상 거부

### REV-T003
동일 Guide에 active Revision이 이미 존재할 때 새 active Revision 생성  
**Expected:** 실패

### REV-T004
OPEN Thread 3개가 있는 Revision 승인  
**Expected:** 현재 Revision APPROVED, OPEN Thread 종료, carry-over 대상 fork

### REV-T005
carry-over가 없을 때 Revision 승인  
**Expected:** Next Revision 자동 생성 안 함

### REV-T006
APPROVED Revision 수정 시도  
**Expected:** 실패

### REV-T007
승인과 Thread 생성 concurrency  
**Expected:** 승인 후 OPEN Thread 0개

---

## Discussion

### DISC-T001
Thread 작성 후 10분 이내 수정  
**Expected:** 성공 + editedAt

### DISC-T002
Thread 작성 후 10분 이후 수정  
**Expected:** 실패

### DISC-T003
Comment 작성 후 5분 이내 수정  
**Expected:** 성공

### DISC-T004
Review 중 Comment soft delete  
**Expected:** placeholder 유지

### DISC-T005
Frozen Revision Comment delete  
**Expected:** 실패

### DISC-T006
다른 Thread Comment를 replyTo로 지정  
**Expected:** 실패

### DISC-T007
Mention 댓글 생성  
**Expected:** CommentMention + Notification 생성

---

## Moderation

### MOD-T001
동일 사용자 동일 댓글 중복 신고  
**Expected:** 두 번째 신고 실패

### MOD-T002
신고 후 작성자가 Comment soft delete  
**Expected:** ADMIN은 evidence snapshot 검토 가능

### MOD-T003
신고 100건 누적  
**Expected:** 자동 Sanction 없음

### MOD-T004
ACCOUNT_SUSPENSION  
**Expected:** 모든 Session revoke + 로그인 거부

---

## Waveform

### WAVE-T001
Waveform 없는 Song 조회  
**Expected:** 응원법 정상 제공

### WAVE-T002
Waveform 재생성  
**Expected:** 기존 Cue startMs/endMs 변경 없음

### WAVE-T003
Worker concurrency  
**Expected:** 동시에 1개 분석 job만 실행

---

# 27. Seed / Fixture Specification

개발/QA 환경에는 최소 다음 fixture를 제공한다.

## Accounts

```text
user_active
user_suspended
user_deleted
reviewer
admin
```

## Authentication

```text
password_only_user
password_google_linked_user
password_kakao_linked_user
password_google_kakao_linked_user
```

## CheerGuide

```text
song_a
├─ CONCERT
│  ├─ v1 APPROVED
│  └─ OFFICIAL_LOCKED
└─ FESTIVAL
   ├─ v1 APPROVED
   └─ v2 UNDER_REVIEW
      ├─ thread_resolved
      └─ thread_open
```

```text
song_b
└─ FESTIVAL
   ├─ v1 APPROVED
   ├─ v2 APPROVED
   └─ v3 DRAFT
      └─ carried_over_thread
```

## Waveform

```text
song_with_waveform
song_without_waveform
waveform_failed_job
```

## Moderation

```text
reported_comment_active
reported_comment_soft_deleted
active_contribution_sanction
active_discussion_sanction
active_account_suspension
```

---

# 28. Operational Runbook

## 28.1 잘못 승인한 Revision

금지:
- APPROVED Revision 직접 수정
- status 되돌리고 내용 변경

처리:
1. 다음 Revision 생성
2. 수정 내용 반영
3. 필요한 Discussion 진행
4. ADMIN 승인
5. Audit 기록

---

## 28.2 Reviewer 계정 탈취 의심

1. Account suspension 또는 Role 회수
2. 전체 Session revoke
3. 최근 Review/Audit 확인
4. 의심 조치 영향 Revision/Thread 검토
5. 필요 시 후속 Revision으로 정정

---

## 28.3 악성 Thread 대량 생성

1. DISCUSSION_SUSPENSION 고려
2. 자동 삭제 금지
3. moderation action으로 숨김 가능
4. Audit 남김
5. rate limit 정책 추가 검토

---

## 28.4 사용자 탈퇴

1. 재인증
2. Session revoke
3. Authentication data 제거
4. PII 비식별화
5. domain history 유지
6. UI 작성자 표시를 `탈퇴한 사용자`로 변경

---

## 28.5 Waveform 생성 실패

1. generation status 확인
2. 원본 transient source 재확인
3. ADMIN 수동 재시도
4. 반복 실패 시 waveform 없이 공개
5. CheerGuide/Cue 기능은 차단하지 않음

---

# 29. Recommended API/Domain Boundary

아래는 구현 언어/프레임워크와 무관한 도메인 경계다.

```text
Identity & Access
├─ Account
├─ Credential
├─ OAuthIdentity
├─ Session
└─ Role

Catalog
├─ Artist
├─ Song
└─ PerformanceSchedule

Cheer Guide
├─ CheerGuide
├─ Revision
├─ Contribution
└─ CheerCue

Discussion
├─ Thread
├─ Comment
└─ Mention

Moderation
├─ Report
├─ Sanction
└─ AuditLog

Notification
└─ Notification

Media Analysis
└─ Waveform
```

초기 구현에서 이를 무조건 물리 모듈/마이크로서비스로 분리할 필요는 없다.  
이 문서의 목적은 **개념 경계와 책임 경계**를 고정하는 것이다.

---

# 30. Non-goals

MVP에서 명시적으로 하지 않는 것:

- 소셜 로그인만으로 회원가입
- Account merge
- 사용자 등급/레벨/신뢰 점수
- 콘텐츠 개인 소유권
- Reddit식 nested comment UI
- 신고 수 기반 자동 제재
- 승인된 Revision 재오픈/직접 수정
- 원본 음원 파일 영구 저장
- Waveform 필수 의존
- 멀티 active Revision branching
- 사용자 임의 Thread 삭제

---

# 31. Open Risks / Launch Checklist

아래는 도메인 정책이 미확정이라기보다 **출시 전 검증이 필요한 운영/법적 리스크**다.

1. 정식 구매 음원의 서버 transient analysis 허용 범위 확인
2. 개인정보처리방침에 실제 수집/보존 항목 반영
3. SecurityEvent/IP 보존기간 최종 결정
4. AuditLog 보존기간 최종 결정
5. 이메일 발송 Provider 및 abuse 대응 정책 확정
6. Rate limit 수치 운영 튜닝
7. 공식 응원법 출처 판단 기준과 운영 절차 정의
8. Copyright/Privacy 신고 처리 절차 세부화

---

# 32. Change Management

이 문서는 코드보다 상위의 도메인 기준이다.

다음 변경은 반드시 문서 변경을 선행하거나 동반한다.

- Role 권한 변경
- Revision state 변경
- CONCERT/FESTIVAL governance 변경
- Account deletion 정책 변경
- OAuth linking 정책 변경
- Report/Sanction 자동화 도입
- 데이터 retention 정책 변경
- Waveform source acquisition 정책 변경

권장 변경 절차:

```text
문제/요구사항
↓
Policy 제안
↓
도메인 영향 분석
↓
DOMAIN_SPECIFICATION.md 수정
↓
필요 시 ADR 작성
↓
ERD/Schema/API/Test 수정
↓
배포
```

---

# 33. Summary

어이어이 바위게의 핵심 모델은 다음 한 문장으로 요약할 수 있다.

> **서비스가 공동으로 관리하는 CONCERT/FESTIVAL 응원법을 사용자가 Contributor로 개선하고, Revision별 토론과 검토를 거쳐 ADMIN이 승인하며, 공연 컨텍스트에 따라 지금 필요한 응원법을 제공하는 시스템.**

핵심 데이터 흐름:

```text
Artist
  ↓
Song
  ↓
CheerGuide(CONCERT/FESTIVAL)
  ↓
Contribution
  ↓
Revision
  ↓
Discussion
  ↓
Review
  ↓
ADMIN Approval
  ↓
Current Approved Revision
  ↓
PerformanceSchedule context
  ↓
사용자에게 적합한 응원법 노출
```

핵심 Governance:

```text
콘텐츠 소유자 없음
사용자는 Contributor
Revision은 immutable
토론은 Revision에 귀속
미해결 논점은 다음 Revision으로 Fork
개인정보 수명과 콘텐츠 수명 분리
신고는 사람이 검토
운영 행위는 Audit
```

이 원칙을 유지하는 것이 어이어이 바위게의 가장 중요한 소프트웨어 자산이다.


# 34. 서비스 공지와 업데이트 (2026-10-26)

응원법 Revision과 독립된 운영 게시물이다. 이번 전환은 기존 공개 화면의 DB 조회만 구현한다.

- 단수 snake_case `service_publication`에 UUIDv7 ID와 notice/update 종류를 둔다.
- 공지는 제목·표시 날짜·분류·일반 텍스트 본문, 업데이트는 제목·표시 날짜·고유 버전명·비어 있지 않은 일반 텍스트 항목 목록을 가진다. HTML로 실행하지 않는다.
- 공개 조회는 is_published=true만 반환하며 표시 날짜 내림차순·ID 내림차순으로 정렬한다. 날짜는 예약 발행 조건이 아니다. 최신 업데이트는 정렬된 공개 결과의 첫 항목이다.
- 공개 DTO에는 공개 내용만 포함한다. 내부 잠금 버전·작성/수정 시각은 노출하지 않는다. DB 오류나 잘못된 저장 내용을 정적 내용으로 대체하지 않는다.
- 현재 공개 공지 1건·업데이트 2건은 migration으로 내용 그대로 이전한다. 주석 처리한 미공개 예시는 이전하지 않는다.
- 기존 미커밋 관리 초안은 보존한다. Console 작성·수정·삭제 화면/API는 후속 범위이며 이번 전환으로 새 쓰기 권한을 열지 않는다. 향후 쓰기는 ACTIVE ADMIN·MFA·Origin 검증과 lock_version 조건부 갱신을 적용한다.
- DB는 종류별 JSON 타입·항목 타입·개수와 버전명 중복을 제약한다. 항목별 공백·길이 등 상세 표기는 application DTO가 검증하며, 쓰기 경로 도입 시 동일 검증을 사용한다.


# 35. 서비스 안내와 약관 (2026-10-27)

공지·업데이트와 별개의 정책 문서이며, 이번 범위는 공개 조회의 DB 전환과 기존 본문 보존이다.

- 단수 snake_case `service_policy`의 각 행은 UUIDv7 ID를 가진 문서 버전이다. 기존 URL의 privacy/terms/copyright/email/ga 다섯 slug만 허용한다.
- slug·양의 정수 version 조합은 고유하다. 제목·목록 설명·시행일·일반 텍스트 문단 목록·변경 안내를 버전별로 보존한다. HTML을 실행하지 않는다.
- 공개 조회는 is_published=true 중 slug별 가장 높은 version 하나만 사용한다. 시행일은 표시 날짜이며 예약 공개 조건이 아니다. 미공개 개정본은 현재 공개본을 바꾸지 않는다.
- 목록과 상세·metadata는 동일한 DB 내용을 사용한다. 알 수 없는 slug와 공개본이 없는 문서는 404다. DB 장애·저장 계약 위반을 404 또는 정적 내용으로 대체하지 않는다.
- migration은 `migration_main@f4efc1a2281ca59a0276971055341e57e137940d`의 기존 다섯 문서와 날짜·목록 설명·하단 안내를 그대로 이전한다. 이는 기존 본문의 사실관계나 법적 적정성을 승인한다는 뜻이 아니다.
- 본문 점검 개정안 다섯 건은 version=2, is_published=false인 초안으로 저장한다. 초안의 시행일은 시안 기준일이며 실제 공개 전 확정한다. 실제 수집·외부 연동·보관 기간·문의처를 확인한 후 별도 개정으로 공개하며 확인되지 않은 사실을 추정해 발행하지 않는다. 문구 작성이 모든 법적 책임의 면제나 법률 적합성 검토 완료를 뜻하지 않는다.
- 이번에는 쓰기 API와 Console 관리 화면을 추가하지 않는다. 향후 개정 공개는 기존 버전을 덮어쓰지 않고 새 버전을 추가하며, 동시 발행 충돌·권한·공개 이력의 불변성은 쓰기 경로 설계 때 구현·검증한다.

# 36. 홈 이미지 캐러셀 (2026-11-24)

사용자 요청의 [CMS 계획](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/HOME-CAROUSEL-CMS-PLAN.md)에 따른 운영 콘텐츠다.
공지·약관·응원법 Revision과 독립적이다. 2026-11-29 사용자가 8단계를 [통합 PR #460](https://github.com/goldmayo/oioi-bwg/pull/460) 하나로 진행하도록 변경했다.
계약·구현과 운영 반영 완료는 구분하며 실행·검증 근거는 해당 PR이 소유한다.

## CAROUSEL-001. 구성과 접근

- 홈 한 곳의 `HomeCarousel`을 관리한다. 단수 snake_case `home_carousel`의 UUIDv7 PK와 고유 `placement=home`을 사용한다.
- 초안·공개본은 각각 최대 10개의 순서 있는 배열이며 배열 위치가 표시 순서다. 항목 ID는 서버 UUIDv7이며 교체·이동에도 유지한다. 임의 ID나 중복 ID를 새 항목으로 접수하지 않는다.
- 항목은 관리용 이름(1~100자), 대체 텍스트(1~500자), 이미지 canonical URL·양의 정수 치수(각 16,384 이하), 선택적 이동 링크와 공개 포함 여부를 가진다. 공백만인 이름·대체 텍스트는 거절한다. 새 항목의 공개 포함 여부는 UI에서 꺼진 상태로 시작한다.
- 이미지는 기존 서버 R2 경계의 `images/home-carousel/`에 새 UUID 키로 업로드한다. AVIF/JPEG/PNG/WebP·빈 파일 제외·5MiB 이하와 실제 포맷·치수를 검사하며 credential은 Console 서버에만 둔다. URL은 현재 canonical base와 전용 경로를 서버에서 재검사한다.
- 2026-11-29 업로드 구현의 입력 자원 제한을 구체화했다. 단일 프레임·디코딩 4천만 픽셀 이하를 허용하고 실제 디코딩 후 방향을 적용한 WebP로 다시 저장한다. 원본 metadata는 제거하며 결과도 5MiB 이하로 제한한다. 기존 앨범 업로드 정책은 변경하지 않는다.
- 이미지 URL은 사용자정보·query·fragment 없는 HTTPS다. 이동 링크는 서비스 내부 경로 또는 사용자정보 없는 HTTPS URL이다. 외부 origin으로 바뀌는 경로·역슬래시·제어 문자·실행 스킴은 거절한다. 임의 HTML을 저장하거나 실행하지 않는다.
- 초안 조회·저장·업로드·공개·전체 숨김은 기존 ACTIVE ADMIN·MFA와 service 인가가 필요하고 mutation은 Origin도 검사한다. Guest·USER·REVIEWER는 공개 projection만 읽는다.
- P12에서는 §4.5에 따라 초안 조회, 저장, 이미지 업로드를 각각 위임할 수 있다. 저장과 업로드에는
  조회 권한도 필요하다. 공개와 전체 숨김은 슈퍼 전용이다. 계정 활성·MFA·Origin 검사는 유지한다.

## CAROUSEL-002. 초안과 공개

- `초안 저장`은 초안만 변경한다. 순서·이미지·링크·포함 여부·항목 삭제를 편집해도 현재 공개본은 유지한다.
- `공개 반영`은 버전이 일치하는 **저장된 초안**의 공개 포함 항목만 순서대로 한 번에 복사한다. 미저장 입력은 먼저 저장하도록 안내하며 요청 본문으로 공개 내용을 대신 받지 않는다.
- `전체 숨김`은 공개본만 비우고 초안은 보존한다. 항목 ID·이미지·alt·링크·치수만 공개하며 관리용 이름·포함 여부·초안·잠금 버전은 공개 DTO에 넣지 않는다.
- 저장·공개·전체 숨김은 캐러셀 전체 `lock_version`을 조건부 갱신하고 증가시킨다. 충돌은 전체 거절하며 이전 입력을 최신 버전으로 자동 재시도하지 않는다. 공개본의 이미지와 순서는 같은 버전이어야 한다.
- 구성 행이 없을 때 관리 조회는 버전 0·빈 배열, 공개 조회는 빈 배열이다. 첫 초안 저장은 버전 0 조건으로 행을 만들고 동시 생성은 하나만 성공한다. DB의 저장 버전은 양수다. 예시 콘텐츠를 migration으로 주입하지 않는다.
- 공개본은 새 공개 반영 또는 전체 숨김까지 유지한다. 과거 공개본 복원 이력을 약속하지 않으며 기존 R2 object는 교체·삭제·업로드 취소로 즉시 제거하지 않는다. orphan 정리는 별도 수명 관리다.
- 비공개 초안은 웹의 목록·메타데이터에 노출하지 않는다는 의미다. 공개 R2 URL 자체의 비밀 보관은 보장하지 않는다.
- 공개 0개는 영역을 생략하고 1개는 단일 이미지로 제공한다. 초기에는 자동 넘김·예약·polling을 제공하지 않는다. 공개 반영은 새 서버 요청·전체 새로고침에서 조회하며 이미 열린 탭·보존된 route의 즉시 교체를 보장하지 않는다.
- DB 장애·계약 위반을 정상 빈 목록이나 정적 이미지로 대체하지 않는다. 실패를 관측하고 기존 앨범 탐색은 유지한다.
