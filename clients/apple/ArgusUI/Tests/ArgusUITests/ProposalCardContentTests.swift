import ArgusCore
import ArgusKit
import Foundation
import Testing

@testable import ArgusUI

@Suite("Proposal card content")
struct ProposalCardContentTests {
  private func proposal(cta: String) throws -> RemoteProposal {
    let json = """
      {"id":"p1","automation_id":"a1","automation_name":"n","title":"t","summary":"s","rationale":"r",
       "confidence":0.8,"status":"pending","created_at":1,"cta":\(cta)}
      """
    return try JSONDecoder().decode(RemoteProposal.self, from: Data(json.utf8))
  }

  private func catalogProposal(cta: String) throws -> ArgusProtocol.Proposal {
    let json = """
      {"id":"p1","run_id":"r1","automation_id":"a1","title":"t","summary":"s","rationale":"r",
       "confidence":0.8,"recommended_action":"start_session","status":"pending","created_at":1,"cta":\(cta)}
      """
    return try ProtocolCodec.decoder.decode(ArgusProtocol.Proposal.self, from: Data(json.utf8))
  }

  @Test("a copy_command shows its command and copies it from either wire shape")
  func copyCommand() throws {
    let cta = #"{"kind":"copy_command","label":"Copy Command","force":false,"command":"xcrun simctl delete X"}"#
    for content in [
      ProposalCardContent(try proposal(cta: cta)),
      ProposalCardContent(try catalogProposal(cta: cta), automationName: nil),
    ] {
      #expect(content.command == "xcrun simctl delete X")
      guard case .copyCommand(let label, let command) = content.cta else {
        Issue.record("expected a copy command")
        return
      }
      #expect(label == "Copy Command")
      #expect(command == "xcrun simctl delete X")
      #expect(content.isPending)
    }
  }

  @Test("a copy_command without a command has no button")
  func emptyCommand() throws {
    #expect(ProposalCardContent(try proposal(cta: #"{"kind":"copy_command","label":"Copy","command":"  "}"#)).cta == nil)
    #expect(ProposalCardContent(try proposal(cta: #"{"kind":"copy_command","label":"Copy"}"#)).cta == nil)
  }

  @Test("an unknown kind has no button, even with a url")
  func unknownKind() throws {
    let content = ProposalCardContent(
      try proposal(cta: #"{"kind":"launch_rocket","label":"Launch","url":"https://example.com"}"#))
    #expect(content.cta == nil)
    #expect(content.command == nil)
  }
}
