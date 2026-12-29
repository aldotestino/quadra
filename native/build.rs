//! What Windows looks for inside the app's file: its icon, its version and its manifest.

use std::path::PathBuf;

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    let target = std::env::var("TARGET").unwrap();
    if !target.ends_with("-windows-msvc") {
        return;
    }
    let root = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let (icon, package) = (root.join("../assets/icon.ico"), root.join("../package.json"));
    for file in [&icon, &package, &root.join("windows.manifest")] {
        println!("cargo:rerun-if-changed={}", file.display());
    }

    // GPUI's dialogs don't load without it, so the tests need it too.
    println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
    println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", root.join("windows.manifest").display());

    let package = std::fs::read_to_string(package).unwrap();
    let version = package.split("\"version\": \"").nth(1).and_then(|rest| rest.split('"').next()).unwrap();
    // GPUI takes the window's icon from the resource with this number.
    let resources = format!(
        r#"1 ICON "{}"
1 VERSIONINFO
FILEVERSION {numbers},0
PRODUCTVERSION {numbers},0
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "041004B0"
    BEGIN
      VALUE "FileDescription", "Buste Paga"
      VALUE "ProductName", "Buste Paga"
      VALUE "FileVersion", "{version}"
      VALUE "ProductVersion", "{version}"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x410, 0x4B0
  END
END
"#,
        icon.display().to_string().replace('\\', "\\\\"),
        numbers = version.replace('.', ","),
    );
    let file = PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("app.rc");
    std::fs::write(&file, resources).unwrap();
    // Without the resource compiler, as in a check from a Mac, the app only has no icon.
    embed_resource::compile(file, embed_resource::NONE).manifest_optional().unwrap();
}
