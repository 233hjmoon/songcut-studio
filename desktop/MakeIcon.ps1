$ErrorActionPreference="Stop"
Add-Type -AssemblyName System.Drawing
$variants = 16,24,32,48,64,128,256
$file=[IO.File]::Create((Join-Path $PSScriptRoot 'studio.ico'))
$out=[IO.BinaryWriter]::new($file)
$out.Write([uint16]0);$out.Write([uint16]1);$out.Write([uint16]$variants.Count)
$offset=6+16*$variants.Count
$parts=foreach($n in $variants){
  $bitmap=[Drawing.Bitmap]::new($n,$n)
  $canvas=[Drawing.Graphics]::FromImage($bitmap)
  $canvas.SmoothingMode='AntiAlias'
  $canvas.ScaleTransform(($n/256.0),($n/256.0))
  $path=[Drawing.Drawing2D.GraphicsPath]::new()
  $path.AddArc(6,6,98,98,180,90);$path.AddArc(152,6,98,98,270,90);$path.AddArc(152,152,98,98,0,90);$path.AddArc(6,152,98,98,90,90);$path.CloseFigure()
  $fill=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,256,256),[Drawing.Color]::FromArgb(249,74,47),[Drawing.Color]::FromArgb(198,37,19),65)
  $canvas.FillPath($fill,$path)
  $hs=12,24,31,19,9
  for($i=0;$i -lt 5;$i++) {
    $h=$hs[$i]*2.93
    $x=128+($i-2)*35.3
    $dx=$h*.21256
    $canvas.FillPolygon([Drawing.Brushes]::White,[Drawing.PointF[]]@(
    [Drawing.PointF]::new(($x-11.4+$dx),(128-$h)),[Drawing.PointF]::new(($x+11.4+$dx),(128-$h)),
    [Drawing.PointF]::new(($x+11.4-$dx),(128+$h)),[Drawing.PointF]::new(($x-11.4-$dx),(128+$h))))
  }
  $png=[IO.MemoryStream]::new();$bitmap.Save($png,[Drawing.Imaging.ImageFormat]::Png)
  $canvas.Dispose();$bitmap.Dispose();$fill.Dispose();$path.Dispose()
  $out.Write([byte]($n%256));$out.Write([byte]($n%256));$out.Write([uint16]0);$out.Write([uint16]1);$out.Write([uint16]32)
  $out.Write([uint32]$png.Length);$out.Write([uint32]$offset);$offset+=$png.Length
  ,$png.ToArray()
  $png.Dispose()
}
foreach($part in $parts){$out.Write([byte[]]$part)}
$out.Dispose()
