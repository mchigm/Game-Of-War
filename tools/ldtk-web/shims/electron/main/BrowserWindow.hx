package electron.main;
class BrowserWindow {
	public var webContents:WebContents;
	public function new(?options:Dynamic) { webContents = new WebContents(); }
	public function setMenu(?menu:Dynamic):Void {}
	public function removeMenu():Void {}
	public function reload():Void {}
	public function setFullScreen(f:Bool):Void {}
	public function setTitle(t:String):Void {}
	public function minimize():Void {}
	public function show():Void {}
	public function hide():Void {}
	public function isFullScreen():Bool return false;
	public function getContentSize():Array<Int> return [0, 0];
	public function maximize():Void {}
	public function destroy():Void {}
	public function on(event:String, cb:Dynamic):Void {}
	public function once(event:String, cb:Dynamic):Void {}
	public function loadFile(path:String, ?opts:Dynamic):Dynamic return null;
}
