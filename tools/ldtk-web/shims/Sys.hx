// Browser shim for the std Sys class (which the renderer uses for logging/cwd).
import haxe.io.Output;

class Sys {
	public static inline function print(v:Dynamic):Void {
		#if js
		js.Browser.console.log(Std.string(v));
		#end
	}
	public static inline function println(v:Dynamic):Void {
		#if js
		js.Browser.console.log(Std.string(v));
		#end
	}
	public static inline function getCwd():String return "/";
	public static inline function setCwd(s:String):Void {}
	public static inline function exit(code:Int):Void {}
	public static inline function args():Array<String> return [];
	public static inline function command(cmd:String, ?args:Array<String>):Int return 0;
	public static inline function systemName():String return "Browser";
	public static inline function time():Float return Date.now().getTime() / 1000.0;
	public static function stderr():Output return new haxe.io.BytesOutput();
	public static function stdout():Output return new haxe.io.BytesOutput();
	public static function stdin():haxe.io.Input return cast null;
}
