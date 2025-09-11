fn main() {
  // Ensure a default RGBA PNG icon exists to satisfy Tauri config defaults
  use std::fs;
  use image::{DynamicImage, ImageBuffer, Rgba};

  let manifest_dir = std::env::var("CARGO_MANIFEST_DIR").unwrap();
  let icons_dir = std::path::Path::new(&manifest_dir).join("icons");
  let icon_path = icons_dir.join("icon.png");
  let _ = fs::create_dir_all(&icons_dir);

  if !icon_path.exists() {
    // Create a valid RGBA8 icon only once to avoid rebuild loops
    let width: u32 = 32; let height: u32 = 32;
    let rgba: ImageBuffer<Rgba<u8>, Vec<u8>> = ImageBuffer::from_pixel(width, height, Rgba([255, 255, 255, 255]));
    let dynimg = DynamicImage::ImageRgba8(rgba);
    let _ = dynimg.save(&icon_path);
  }

  tauri_build::build();
}
