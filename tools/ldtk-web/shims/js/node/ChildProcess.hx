package js.node;
class ChildProcess {
	public var stdout:Dynamic = new Stream();
	public var stderr:Dynamic = new Stream();
	public function new() {}
	public function on(event:String, cb:Dynamic):Void {}
	public function kill(?signal:String):Void {}
	public static function spawn(name:String, args:Array<String>, ?opts:Dynamic):ChildProcess return new ChildProcess();
}
class Stream {
	public function new() {}
	public function on(event:String, cb:Dynamic):Void {}
}
