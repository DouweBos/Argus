#if DEBUG
  import ArgusCore
  import ArgusUI
  import PDFKit
  import SwiftUI

  /// ⌘P Quick Open over a worktree's files.
  enum FileStories {
    static var all: [GalleryStory] {
      [
        quickOpen("files/quick-open", text: ""),
        quickOpen("files/quick-open/query", text: "quick"),
        tree("files/tree", edit: nil),
        tree("files/tree/new-file", edit: .create(parent: "src/components", folder: false)),
        tree("files/tree/rename", edit: .rename(path: "src/lib/fuzzyMatch.ts", folder: false)),
        tree("files/tree/rename-error", edit: .rename(path: "src/App.tsx", folder: false), error: "A name can’t contain “/”."),
        GalleryStory("previews/markdown-readme", size: CGSize(width: 820, height: 1400)) {
          MarkdownPreview(text: GalleryFixtures.previewReadme, document: PreviewStories.document)
        },
        GalleryStory("previews/mermaid", size: CGSize(width: 720, height: 1100)) {
          PreviewStories.diagrams.padding(20)
        },
        GalleryStory("previews/pdf", size: CGSize(width: 720, height: 900)) {
          PDFDocumentView(document: PDFDocument(data: GalleryFixtures.previewPDF())!)
        },
        GalleryStory("previews/html", size: CGSize(width: 820, height: 520)) {
          SandboxedHTMLView(
            html: GalleryFixtures.previewHTML,
            document: MarkdownDocument(path: "site/index.html", loadFile: { GalleryFixtures.previewFile($0) }, open: { _ in }))
        },
        GalleryStory("previews/notebook", size: CGSize(width: 820, height: 1100)) {
          NotebookView(
            text: GalleryFixtures.previewNotebook,
            document: MarkdownDocument(path: "analysis/build-times.ipynb", loadFile: { GalleryFixtures.previewFile($0) }, open: { _ in }))
        },
        GalleryStory("previews/office", size: CGSize(width: 820, height: 900)) {
          QuickLookFileView(data: GalleryFixtures.previewDocx(), name: "docs/rollout-plan.docx")
        },
        GalleryStory("previews/large-file", size: CGSize(width: 900, height: 560)) {
          LargeFileView(pager: GalleryFixtures.previewLargePager(), limitation: "edit")
        },
        GalleryStory("previews/transcript-mermaid", size: CGSize(width: 720, height: 1100)) {
          TranscriptMermaidStory()
          .padding(20)
            .frame(maxHeight: .infinity, alignment: .top)
        },
      ]
    }

    private static func quickOpen(_ id: String, text: String) -> GalleryStory {
      GalleryStory(id, size: CGSize(width: 640, height: 0), fixtures: GalleryFixtures.files) {
        QuickOpenStory(text: text)
      }
    }
  }

  extension FileStories {
    fileprivate static func tree(_ id: String, edit: CodeTreeEdit?, error: String? = nil) -> GalleryStory {
      GalleryStory(id, size: CGSize(width: 300, height: 560), fixtures: GalleryFixtures.files) {
        FilesTreeStory(edit: edit, error: error)
      }
    }
  }

  /// The code view's Files navigator, with its inline name field when `edit` is set.
  private struct FilesTreeStory: View {
    @Environment(HostStore.self) private var host
    let edit: CodeTreeEdit?
    let error: String?
    @State private var code: CodeSession?

    var body: some View {
      Group {
        if let code { CodeNavigator(code: code, activePath: "src/lib/fuzzyMatch.ts") } else { Color.clear }
      }
      .frame(width: 300, height: 560)
      .task {
        let session = CodeSession(sessionId: "s1", store: CodeStore(host: host))
        session.navigatorMode = .files
        session.expandedFolders = ["src", "src/components", "src/lib"]
        await session.loadFileList(force: true)
        session.treeEdit = edit
        session.treeEditError = error
        code = session
      }
    }
  }

  /// What the preview stories share with the phone's.
  @MainActor
  enum PreviewStories {
    static var document: MarkdownDocument {
      MarkdownDocument(
        path: "README.md", loadFile: { GalleryFixtures.previewFile($0) }, open: { _ in })
    }

    static var diagrams: some View {
      VStack(alignment: .leading, spacing: 16) {
        MermaidDiagramView(source: GalleryFixtures.previewFlowchart)
        MermaidDiagramView(source: GalleryFixtures.previewSequence)
        MermaidDiagramView(source: GalleryFixtures.previewBroken)
      }
      .frame(maxHeight: .infinity, alignment: .top)
    }
  }

  /// A reply holding diagrams, re-measured as each one draws, as a transcript row is.
  private struct TranscriptMermaidStory: View {
    @State private var rendered = TranscriptMarkdown.render(markdown: GalleryFixtures.previewTranscript)

    var body: some View {
      TranscriptMessageText(rendered: rendered, unit: nil, diagramsDrawn: MermaidRenders.shared.count)
    }
  }

  private struct QuickOpenStory: View {
    @Environment(HostStore.self) private var host
    let text: String
    @State private var code: CodeSession?

    var body: some View {
      Group {
        if let code { QuickOpenView(code: code) } else { Color.clear.frame(height: 420) }
      }
      .padding(20)
      .task {
        let session = CodeSession(sessionId: "s1", store: CodeStore(host: host))
        await session.loadFileList(force: true)
        session.quickOpen.text = text
        code = session
      }
    }
  }
#endif
