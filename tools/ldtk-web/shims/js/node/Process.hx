package js.node;
class Process {
	public var platform:String = "darwin";
	public var arch:String = "x64";
	public var argv:Array<String> = [];
	public var versions:haxe.DynamicAccess<String>;
	public function new() { versions = {}; }
	public function cwd():String return "/";
}
