package dev.houwert.argus.ui.gallery

import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.CustomWidget
import dev.houwert.argus.kit.protocol.generated.WidgetDataset
import dev.houwert.argus.kit.protocol.generated.WidgetNode
import dev.houwert.argus.kit.protocol.generated.WidgetNodeType
import dev.houwert.argus.kit.protocol.generated.WidgetSource
import dev.houwert.argus.kit.protocol.generated.WidgetSourceArgus
import dev.houwert.argus.kit.protocol.generated.WidgetSourceCommand
import dev.houwert.argus.kit.protocol.generated.WidgetSourceMcp
import dev.houwert.argus.kit.protocol.generated.WidgetSourceNone
import dev.houwert.argus.kit.protocol.generated.WidgetStatus
import dev.houwert.argus.kit.protocol.generated.WidgetTemplate
import dev.houwert.argus.kit.protocol.generated.WidgetView
import kotlinx.serialization.builtins.ListSerializer

/**
 * The custom widgets the galleries draw: the host's nine templates as `widgets.templates` returns them at
 * [NOW], and a computer's widgets in every state. Shared with the app's screen stories.
 */
object WidgetFixtures {
  /** 2026-12-19T12:00:00Z, the time the templates were rendered at. */
  const val NOW = 1_797_681_600_000L

  val templates: List<WidgetTemplate> by lazy {
    ProtocolJson.json.decodeFromString(ListSerializer(WidgetTemplate.serializer()), TEMPLATES)
  }

  fun template(id: String): WidgetTemplate = templates.first { it.id == id }

  private fun widget(
    id: String,
    template: String,
    status: String,
    refreshedMinutesAgo: Int?,
    view: WidgetView? = template(template).view,
    error: String? = null,
    link: String? = null,
  ): CustomWidget {
    val start = template(template)
    val source = when (start.sourceLabel) {
      "GitHub", "Script" -> WidgetSource.Command(WidgetSourceCommand("command", "gh pr list --json number,title", "/Users/maya/Work/argus", status != "needs_approval"))
      "Linear", "PostHog" -> WidgetSource.Mcp(WidgetSourceMcp("mcp", start.sourceLabel.lowercase(), "query", emptyMap()))
      "Argus" -> WidgetSource.Argus(WidgetSourceArgus("argus", WidgetDataset.usage))
      else -> WidgetSource.None(WidgetSourceNone("none"))
    }
    return CustomWidget(
      title = start.title, accent = start.accent, sizes = start.sizes, layout = WidgetNode(WidgetNodeType.stack), source = source,
      refreshMinutes = 15, id = id, prompt = start.prompt, templateId = template, sourceLabel = start.sourceLabel,
      status = WidgetStatus(status), error = error, refreshedAt = refreshedMinutesAgo?.let { (NOW - it * 60_000L).toDouble() },
      view = view, resolvedLink = link, createdAt = (NOW - 86_400_000L).toDouble(), updatedAt = NOW.toDouble(),
    )
  }

  /** PRs to review fine, CI on main failing to refresh, on-call waiting for approval, spend refreshing, a countdown. */
  val widgets: List<CustomWidget> by lazy {
    listOf(
      widget("w-prs", "prs-to-review", "ok", 5, link = "https://github.com/houwert/argus/pulls"),
      widget("w-ci", "ci-main", "failed", 120, error = "Exited with code 1: gh: not logged in"),
      widget("w-oncall", "on-call", "needs_approval", null, view = null),
      widget("w-spend", "agent-spend", "refreshing", 14),
      widget("w-release", "release-countdown", "ok", 2),
      widget("w-cycle", "cycle-progress", "never", null, view = null),
    )
  }

  private const val TEMPLATES = """[
    {"id":"prs-to-review","title":"PRs to review","description":"Count and newest PRs waiting on your review","prompt":"A small widget listing my open PRs on argus that wait for my review, newest first","source_label":"GitHub","accent":"blue","sizes":["small","medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","sizes":["small","large"],"text":"argus","style":"caption"},{"type":"text","sizes":["medium"],"text":"argus · 4 PRs to review","style":"caption"},{"type":"metric","sizes":["small","large"],"value":"4","label":"PRs to review"},{"type":"list","sizes":["medium","large"],"rows":[{"title":"Custom widgets on the Home Screen","caption":"#812 · maya · 2h ago","link":"https://github.com/houwert/argus/pull/812"},{"title":"Faster worktree setup","caption":"#809 · sam · 5h ago","link":"https://github.com/houwert/argus/pull/809"},{"title":"Fix sign-in timeout on Android","caption":"#806 · lee · 20h ago","link":"https://github.com/houwert/argus/pull/806"},{"title":"Peacock: ring progress","caption":"#801 · ana · 30h ago","link":"https://github.com/houwert/argus/pull/801"}],"empty":"Nothing waiting on you"}]}},
    {"id":"my-open-prs","title":"My open PRs","description":"Your PRs with their checks and review state","prompt":"A medium widget with my open PRs on argus, each with its checks and review state","source_label":"GitHub","accent":"indigo","sizes":["medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"My PRs · 3 open","style":"caption"},{"type":"list","rows":[{"title":"Custom widgets on the Home Screen","caption":"#812 · Review required","badge":"pending","tone":"warn","link":"https://github.com/houwert/argus/pull/812"},{"title":"Widget intro sheet","caption":"#810 · Approved","badge":"passing","tone":"ok","link":"https://github.com/houwert/argus/pull/810"},{"title":"Refresh scheduler","caption":"#807 · Changes requested","badge":"failing","tone":"fail","link":"https://github.com/houwert/argus/pull/807"}],"empty":"No open PRs"}]}},
    {"id":"ci-main","title":"CI on main","description":"The last run of each workflow on main","prompt":"A small widget with the CI status on main for argus, per workflow","source_label":"GitHub","accent":"green","sizes":["small","medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"CI main","style":"caption"},{"type":"badge","text":"passing","tone":"ok"},{"type":"list","rows":[{"title":"CI","caption":"1h ago","badge":"success","tone":"ok","link":"https://github.com/houwert/argus/actions"},{"title":"Release","caption":"6h ago","badge":"success","tone":"ok","link":"https://github.com/houwert/argus/actions"},{"title":"Lint","caption":"1h ago","badge":"success","tone":"ok","link":"https://github.com/houwert/argus/actions"},{"title":"Nightly","caption":"14h ago","badge":"failure","tone":"fail","link":"https://github.com/houwert/argus/actions"}]}]}},
    {"id":"release-countdown","title":"Release countdown","description":"Days to the next release, with its version","prompt":"A small countdown to our next release, v0.94 on Friday","source_label":"Static","accent":"orange","sizes":["small","medium"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"Release","style":"caption"},{"type":"text","text":"v0.94","style":"title"},{"type":"countdown","label":"ships in","date":1797940800000}]}},
    {"id":"cycle-progress","title":"Cycle progress","description":"Linear cycle: done, left and issues at risk","prompt":"A medium widget with my team's current Linear cycle: done and left, and the issues at risk","source_label":"Linear","accent":"purple","sizes":["small","medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","sizes":["small","large"],"text":"Cycle 31","style":"caption"},{"type":"text","sizes":["medium"],"text":"Cycle 31 · 9 left","style":"caption"},{"type":"metric","sizes":["small","large"],"value":"9","label":"left"},{"type":"progress","shape":"bar","fraction":0.6086956521739131},{"type":"list","sizes":["medium","large"],"label":"2 at risk","rows":[{"title":"Fix sign-in timeout","caption":"ARG-412","badge":"Blocked","tone":"warn"},{"title":"Widget refresh on push","caption":"ARG-418","badge":"At risk","tone":"warn"}]}]}},
    {"id":"crash-free","title":"Crash-free sessions","description":"Crash-free rate with a 7-day trend","prompt":"A small widget with our app's crash-free sessions rate from PostHog and a 7-day sparkline","source_label":"PostHog","accent":"teal","sizes":["small","medium"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"Crash-free","style":"caption"},{"type":"metric","value":"99.6%","delta":"+0.2%","tone":"ok"},{"type":"sparkline","points":[0.991,0.993,0.99,0.995,0.994,0.997,0.996]}]}},
    {"id":"agent-spend","title":"Agent spend","description":"This week's usage across your accounts","prompt":"A small widget with this week's agent spend and a daily sparkline","source_label":"Argus","accent":"pink","sizes":["small","medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"Agent spend","style":"caption"},{"type":"metric","value":"$42","label":"this week"},{"type":"sparkline","points":[4.1,7.8,5.2,9.6,6.4,3.9,5.3]},{"type":"list","sizes":["large"],"rows":[{"title":"Claude Code","badge":"$37"},{"title":"Codex","badge":"$6"}]}]}},
    {"id":"agents-at-work","title":"Agents at work","description":"Running and waiting agents per project","prompt":"A widget with my running and waiting agents per project","source_label":"Argus","accent":"graphite","sizes":["small","medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","sizes":["small","large"],"text":"Agents","style":"caption"},{"type":"text","sizes":["medium"],"text":"Agents · 5 running · 2 waiting","style":"caption"},{"type":"stack","sizes":["small","large"],"axis":"horizontal","spacing":12,"children":[{"type":"metric","value":"5","label":"running"},{"type":"metric","value":"2","label":"waiting","tone":"warn"}]},{"type":"list","sizes":["medium","large"],"rows":[{"title":"argus","caption":"3 running","badge":"1 waiting","tone":"warn"},{"title":"peacock","caption":"1 running","badge":"1 waiting","tone":"warn"},{"title":"houwert.dev","caption":"1 running","badge":"0 waiting","tone":"warn"}],"empty":"No agents at work"}]}},
    {"id":"on-call","title":"On-call","description":"Who is on call, and until when","prompt":"A small widget showing who is on call for our team and until when, from our on-call script","source_label":"Script","accent":"red","sizes":["small","medium"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"On call","style":"caption"},{"type":"text","text":"Maya Chen","style":"title","max_lines":1},{"type":"text","text":"until Dec 21","style":"caption"},{"type":"text","sizes":["medium"],"text":"Next: Sam Okafor","style":"body"}]}}
  ]"""
}
