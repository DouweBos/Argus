import ArgusSyntax
import ArgusUI
import SwiftUI

/// A workflow's definition at a commit or branch, read-only.
struct WorkflowFileView: View {
  @Environment(HostStore.self) private var host

  let sessionId: String
  let path: String
  let ref: String
  let label: String

  @State private var text: String?
  @State private var error: String?

  var body: some View {
    Group {
      if let text {
        CodeView(text: text, language: .yaml)
      } else if let error {
        EmptyState(icon: Icon.warning, title: "Couldn't read the workflow", body: error, selectable: true)
      } else {
        Screen { Loading(label: "Reading the workflow") }
      }
    }
    .navigationTitle(label)
    .navigationBarTitleDisplayMode(.inline)
    .task(id: "\(path)@\(ref)") {
      do {
        text = try await host.actionsWorkflowFile(sessionId: sessionId, path: path, ref: ref)
      } catch {
        guard !HostStore.isCancellation(error) else { return }
        self.error = HostStore.describe(error)
      }
    }
  }
}

/// Starts a workflow by hand: which one, on which branch, and the inputs it asks for.
/// GitHub doesn't say which run that became, so `onDispatched` refreshes the list.
struct ActionsDispatchSheet: View {
  @Environment(\.theme) private var theme
  @Environment(\.dismiss) private var dismiss
  @Environment(HostStore.self) private var host

  let sessionId: String
  let workflows: [ArgusProtocol.CiWorkflow]
  let onDispatched: () -> Void

  @State private var ref: String
  @State private var forms: [Int: ArgusProtocol.CiDispatchForm] = [:]
  @State private var checked = false
  @State private var workflowId = 0
  @State private var values: CiDispatchValues?
  @State private var sending = false
  @State private var failure: String?

  init(sessionId: String, branch: String, workflows: [ArgusProtocol.CiWorkflow], onDispatched: @escaping () -> Void) {
    self.sessionId = sessionId
    self.workflows = workflows.filter(\.enabled)
    self.onDispatched = onDispatched
    _ref = State(initialValue: branch)
  }

  /// Only workflows with a `workflow_dispatch` trigger at this ref.
  private var dispatchable: [ArgusProtocol.CiWorkflow] {
    workflows.filter { forms[Int($0.id)]?.dispatchable == true }
  }

  private var form: ArgusProtocol.CiDispatchForm? { forms[workflowId] }

  private var problems: [String] { form.flatMap { f in values?.problems(f) } ?? [] }

  var body: some View {
    NavigationStack {
      Form {
        if let failure {
          Section { Banner(text: failure, tone: .danger, wraps: true) }.listRowBackground(Color.clear)
        }
        Section {
          TextField("Branch or tag", text: $ref)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .font(.body.monospaced())
            .onSubmit { Task { await check() } }
          if !dispatchable.isEmpty {
            Picker("Workflow", selection: $workflowId) {
              ForEach(dispatchable, id: \.id) { Text($0.name).tag(Int($0.id)) }
            }
          }
        } footer: {
          if checked && dispatchable.isEmpty {
            Text("No workflow here can be started by hand at \(ref). A workflow needs a workflow_dispatch trigger.")
          }
        }
        if let form, values != nil {
          if form.unreadable {
            Section {
              MutedText("Argus couldn't read this workflow's inputs. It starts with none, so it uses its own defaults.")
            }
          }
          ForEach(form.inputs, id: \.name) { input in
            Section {
              field(input)
            } header: {
              Text(input.required ? "\(input.name) · required" : input.name)
            } footer: {
              if !input.description.isEmpty { Text(input.description) }
            }
          }
        }
      }
      .overlay { if !checked { Loading(label: "Reading the workflows") } }
      .navigationTitle("Run workflow")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
        ToolbarItem(placement: .confirmationAction) {
          if sending {
            ProgressView()
          } else {
            Button("Run") { Task { await send() } }
              .disabled(form?.dispatchable != true || !problems.isEmpty || ref.trimmingCharacters(in: .whitespaces).isEmpty)
          }
        }
      }
      .tint(theme.accent)
      .task { await check() }
      .onChange(of: workflowId) { _, id in values = forms[id].map(CiDispatchValues.init) }
    }
  }

  @ViewBuilder
  private func field(_ input: ArgusProtocol.CiDispatchInput) -> some View {
    let binding = Binding(get: { values?[input.name] ?? "" }, set: { values?[input.name] = $0 })
    switch input.type {
    case .boolean:
      Toggle("On", isOn: Binding(get: { binding.wrappedValue == "true" }, set: { binding.wrappedValue = $0 ? "true" : "false" }))
    case .choice:
      Picker("Option", selection: binding) {
        ForEach(input.options, id: \.self) { Text($0).tag($0) }
      }
    case .number:
      TextField(input.default.isEmpty ? "Number" : input.default, text: binding)
        .keyboardType(.decimalPad)
        .foregroundStyle(problems.contains(input.name) && !binding.wrappedValue.isEmpty ? theme.error : theme.text)
    default:
      TextField(input.type == .environment ? "Environment" : "Value", text: binding)
        .textInputAutocapitalization(.never)
        .autocorrectionDisabled()
    }
  }

  /// Every workflow's form at `ref`; keeps the picked one when it still applies.
  private func check() async {
    let target = ref.trimmingCharacters(in: .whitespaces)
    guard !target.isEmpty else { return }
    var next: [Int: ArgusProtocol.CiDispatchForm] = [:]
    for workflow in workflows {
      next[Int(workflow.id)] = try? await host.actionsDispatchForm(
        sessionId: sessionId, path: workflow.path, ref: target)
    }
    forms = next
    checked = true
    if form?.dispatchable != true { workflowId = dispatchable.first.map { Int($0.id) } ?? 0 }
    values = form.map(CiDispatchValues.init)
  }

  private func send() async {
    guard let form, let values else { return }
    sending = true
    failure = nil
    let sent = await host.dispatchActionsWorkflow(
      sessionId: sessionId, workflowId: workflowId, ref: ref.trimmingCharacters(in: .whitespaces),
      inputs: form.unreadable ? [:] : values.inputs(form))
    sending = false
    if sent {
      onDispatched()
      dismiss()
    } else {
      failure = host.lastError ?? "GitHub didn't start the workflow."
    }
  }
}
