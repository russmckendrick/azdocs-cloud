// A GitHub Mac starts with a screen too small for the window the export photographs:
// the app folds its panels away. This picks a bigger mode, sharp if there is one.
import CoreGraphics

let display = CGMainDisplayID()
let options = [kCGDisplayShowDuplicateLowResolutionModes: true] as CFDictionary
let modes = CGDisplayCopyAllDisplayModes(display, options) as? [CGDisplayMode] ?? []
let describe = { (m: CGDisplayMode) in "\(m.width)x\(m.height) (\(m.pixelWidth)x\(m.pixelHeight))" }
print("Screen modes:", modes.map(describe).joined(separator: ", "))

// Room for a 1380x850 window below the menu bar.
let roomy = modes.filter { $0.width >= 1440 && $0.height >= 900 }
let best = roomy.min { a, b in
    let sharp = (a.pixelWidth > a.width, b.pixelWidth > b.width)
    return sharp.0 != sharp.1 ? sharp.0 : a.width * a.height < b.width * b.height
}
guard let mode = best else { fatalError("No screen mode is large enough for the screenshots.") }

// For the session: CGDisplaySetDisplayMode would undo itself when this script ends.
var change: CGDisplayConfigRef?
guard CGBeginDisplayConfiguration(&change) == .success,
      CGConfigureDisplayWithDisplayMode(change, display, mode, nil) == .success,
      CGCompleteDisplayConfiguration(change, .forSession) == .success
else { fatalError("The screen would not change mode.") }
print("Using", describe(mode))
