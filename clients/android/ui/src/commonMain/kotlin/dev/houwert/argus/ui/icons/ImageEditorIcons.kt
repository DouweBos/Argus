package dev.houwert.argus.ui.icons

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.automirrored.outlined.RotateLeft
import androidx.compose.material.icons.outlined.Crop
import androidx.compose.material.icons.outlined.CropSquare
import androidx.compose.material.icons.outlined.Gesture
import androidx.compose.material.icons.outlined.HideSource
import androidx.compose.material.icons.outlined.NorthEast
import androidx.compose.material.icons.outlined.Place
import androidx.compose.ui.graphics.vector.ImageVector

// The image editor's tools.

val Icon.crop: ImageVector get() = Icons.Outlined.Crop
val Icon.markPin: ImageVector get() = Icons.Outlined.Place
val Icon.markBox: ImageVector get() = Icons.Outlined.CropSquare
val Icon.markArrow: ImageVector get() = Icons.Outlined.NorthEast
val Icon.draw: ImageVector get() = Icons.Outlined.Gesture
val Icon.redact: ImageVector get() = Icons.Outlined.HideSource
val Icon.rotateLeft: ImageVector get() = Icons.AutoMirrored.Outlined.RotateLeft
val Icon.redo: ImageVector get() = Icons.AutoMirrored.Outlined.Redo
