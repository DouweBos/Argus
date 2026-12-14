package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import dev.houwert.argus.core.ci.ActionsStore
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.ui.code.CodeView
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.syntax.SyntaxLanguage
import kotlinx.coroutines.launch

/** A workflow file as it was at [ref] (a run's head commit), read-only and highlighted. */
@Composable
fun WorkflowFileView(store: ActionsStore, path: String, ref: String, modifier: Modifier = Modifier) {
  val scope = rememberCoroutineScope()
  var text by remember(path, ref) { mutableStateOf<String?>(null) }
  var failure by remember(path, ref) { mutableStateOf<String?>(null) }
  suspend fun load() {
    try {
      text = store.workflowFile(path, ref)
      failure = null
    } catch (e: Exception) {
      if (!HostStore.isQuiet(e)) failure = HostStore.describe(e)
    }
  }
  LaunchedEffect(path, ref) { load() }
  val shown = text
  val reason = failure
  when {
    shown != null -> CodeView(shown, SyntaxLanguage.detect(path, null), modifier.fillMaxSize())
    reason != null -> EmptyState(Icons.file, "Couldn't read the workflow file", modifier, body = PullRequestLabels.explain(reason)) {
      Btn("Try again", tone = ButtonTone.Secondary, small = true, hugs = true) { scope.launch { load() } }
    }
    else -> Loading("Reading the workflow file", modifier.fillMaxSize())
  }
}
