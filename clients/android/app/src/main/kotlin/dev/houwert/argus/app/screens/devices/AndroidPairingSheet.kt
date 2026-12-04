package dev.houwert.argus.app.screens.devices

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.devices.AndroidPairingModel
import dev.houwert.argus.core.devices.AndroidPairingModel.Step
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.BodyText
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.DividedColumn
import dev.houwert.argus.ui.components.Field
import dev.houwert.argus.ui.components.FormSheet
import dev.houwert.argus.ui.components.ListRow
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.TextInput
import dev.houwert.argus.ui.components.TextKeyboard
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

private val steps = listOf(
  "On the phone, open Settings, then Developer options, and turn on Wireless debugging.",
  "Tap Pair device with pairing code.",
  "Pick the phone below, or type the IP address and port it shows, then enter the 6-digit code.",
)

/**
 * Pair and connect an Android phone over Wi-Fi: pick it from the network or type its address,
 * enter the code it shows, then connect. [onConnected] gets the new device's serial.
 */
@Composable
fun AndroidPairingSheet(model: AndroidPairingModel, onDismiss: () -> Unit, onConnected: (String) -> Unit) {
  val state by model.state.collectAsState()
  val scope = rememberCoroutineScope()

  LaunchedEffect(model) { model.discover() }

  fun primary() {
    when (state.step) {
      Step.Pair -> scope.launch { model.pair() }
      Step.Connect -> scope.launch {
        model.connect()
        model.state.value.connectedSerial?.let(onConnected)
      }
      Step.Done -> onDismiss()
    }
  }

  val done = state.step == Step.Done
  FormSheet(
    "Pair Android Phone",
    onDismiss,
    confirmLabel = when (state.step) {
      Step.Pair -> if (state.busy) "Pairing" else "Pair"
      Step.Connect -> if (state.busy) "Connecting" else "Connect"
      Step.Done -> null
    },
    confirmEnabled = when (state.step) {
      Step.Pair -> state.canPair
      Step.Connect -> state.canConnect
      Step.Done -> true
    },
    onConfirm = ::primary,
    cancelLabel = if (done) "Done" else "Cancel",
  ) {
    state.error?.let { Banner(it, tone = Tone.Danger) }
    if (!done) {
      Field("On the phone") {
        steps.forEachIndexed { index, step -> BodyText("${index + 1}. $step") }
      }
      if (state.discoveryAvailable != null) {
        Field("On this network") {
          PhoneList(state, onChoose = { phone ->
            model.choose(phone)
            if (model.state.value.step == Step.Connect) primary()
          })
        }
      }
    }
    when (state.step) {
      Step.Pair -> {
        Field("Pair", caption = "The address and code are under Pair device with pairing code.") {
          ThemedTextField(state.pairingAddress, model::setPairingAddress, "IP address and port", mono = true, input = TextInput.Code)
          ThemedTextField(
            state.pairingCode, model::setPairingCode, "6-digit pairing code", keyboard = TextKeyboard.DecimalPad,
            mono = true, input = TextInput.Code, onSubmit = ::primary,
          )
        }
        Btn("Already paired? Connect", tone = ButtonTone.Ghost, small = true, enabled = !state.busy) { model.skipToConnect() }
      }
      Step.Connect ->
        Field(
          "Connect",
          caption = "Paired. Now enter the IP address and port at the top of the Wireless debugging screen; " +
            "it's a different port from pairing.",
        ) {
          ThemedTextField(
            state.connectAddress, model::setConnectAddress, "IP address and port", mono = true, input = TextInput.Code,
            onSubmit = ::primary,
          )
        }
      Step.Done ->
        Field("Connected", caption = "Connected. The phone is in the device list and streams like one on a cable.") {
          val theme = ArgusTheme.colors
          Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icon.done, null, Modifier.size(18.dp), tint = theme.success)
            Text(state.connectedSerial ?: "Connected", color = theme.success, style = argusFont(15))
          }
        }
    }
  }
}

@Composable
private fun PhoneList(state: AndroidPairingModel.State, onChoose: (AndroidPairingModel.Phone) -> Unit) {
  when {
    state.discoveryAvailable == false ->
      MutedText("Phones on this network can't be found automatically here. Type the address the phone shows.")
    state.phones.isEmpty() ->
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        CircularProgressIndicator(Modifier.size(14.dp), color = ArgusTheme.colors.textMuted, strokeWidth = 2.dp)
        MutedText("Looking for phones with Wireless debugging on")
      }
    else ->
      DividedColumn {
        state.phones.forEach { phone ->
          ListRow(
            phone.label,
            subtitle = phone.pairingAddress?.let { "Ready to pair · $it" } ?: phone.connectAddress?.let { "Paired · $it" },
            icon = Icon.pairPhone,
            trailing = {
              Btn(
                if (phone.pairingAddress != null) "Pair" else "Connect", tone = ButtonTone.Secondary, small = true,
                hugs = true, enabled = !state.busy,
              ) { onChoose(phone) }
            },
          )
        }
      }
  }
}
