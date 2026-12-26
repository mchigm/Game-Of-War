package electron.main;
class WebContents {
	public var backgroundThrottling:Bool = false;
	public function new() {}
	public function send(name:String, ?a:Dynamic, ?b:Dynamic, ?c:Dynamic):Void {}
	public function setZoomFactor(f:Float):Void {}
	public function getZoomFactor():Float return 1;
	public function toggleDevTools():Void {}
	public function openDevTools():Void {}
	public function closeDevTools():Void {}
	public function isDevToolsOpened():Bool return false;
	public function reload():Void {}
}
