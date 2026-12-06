package dev.houwert.argus.kit.account

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Which app a member is (Argus, Proteus, …), signed by the member's own key so the service can't relabel it.
 * Members without one are Argus. A mirror of `MemberApp` / `apps.ts` in `packages/remote-protocol/src/account`.
 */
data class MemberApp(val id: String, val label: String? = null, val sig: String) {
  val identity: MemberAppIdentity get() = MemberAppIdentity(id, label)

  fun toJson(): JsonObject = buildJsonObject {
    put("id", id)
    label?.let { put("label", it) }
    put("sig", sig)
  }

  companion object {
    /** Shape only, like a decoder: [AccountBody.member] also checks the id and label. */
    fun fromJson(element: JsonElement?): MemberApp? {
      val o = element as? JsonObject ?: return null
      val label = o["label"]
      return MemberApp(
        id = JsonField.string(o["id"]) ?: return null,
        label = if (label == null) null else JsonField.string(label) ?: return null,
        sig = JsonField.string(o["sig"], 1) ?: return null,
      )
    }

    /** An app as the log schema takes it: a short lowercase token and, optionally, a member-name label. */
    fun valid(app: MemberApp): Boolean = AccountBody.validKind(app.id) && (app.label == null || AccountBody.validName(app.label))
  }
}

/** What an embedder declares: an app token and, optionally, how to call it. */
data class MemberAppIdentity(val id: String, val label: String? = null) {
  /** Its own label, a known name, or the token capitalised. */
  val displayName: String get() = appDisplayName(id, label)

  /** Signed with the member's own key, for its join or link. */
  fun sign(memberId: String, signPub: String, seed: ByteArray): MemberApp =
    MemberApp(id, label, AccountCodec.sign(AccountCodec.appSigningBytes(memberId, signPub, id, label), seed))

  companion object {
    const val DEFAULT_ID = "argus"
    val ARGUS = MemberAppIdentity(DEFAULT_ID)
  }
}

private val APP_NAMES = mapOf("argus" to "Argus", "proteus" to "Proteus")

fun appDisplayName(id: String, label: String? = null): String =
  label?.takeIf { it.isNotEmpty() } ?: APP_NAMES[id] ?: id.replaceFirstChar { it.uppercaseChar() }

/** The app id a member joined as; members from before apps are Argus. */
val AccountMember.appId: String get() = app?.id ?: MemberAppIdentity.DEFAULT_ID

val AccountMember.appLabel: String get() = appDisplayName(appId, app?.label)

/** "Proteus runner on Douwe's MacBook". */
val AccountMember.title: String get() = "$appLabel on $name"

/** True when the member carries no app, or a well-formed one its own key signed. */
val AccountMember.appVerified: Boolean
  get() {
    val app = app ?: return true
    return MemberApp.valid(app) && AccountCodec.verify(AccountCodec.appSigningBytes(id, signPub, app.id, app.label), app.sig, signPub)
  }

/** Whether a recorded member still says what the subject declared. */
fun AccountMember.sameApp(declared: MemberAppIdentity): Boolean = appId == declared.id && (app?.label ?: "") == (declared.label ?: "")

/** This member with [app] signed into it by its own key. */
fun AccountMember.withApp(app: MemberAppIdentity, seed: ByteArray): AccountMember = copy(app = app.sign(id, signPub, seed))

internal fun JsonElement?.isAbsent() = this == null || this is JsonNull
