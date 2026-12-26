package js.node;
class Buffer {
	var data:haxe.io.Bytes;
	public function new(data:haxe.io.Bytes) { this.data = data; }
	public static function from(str:String):Buffer return new Buffer(haxe.io.Bytes.ofString(str));
	public static function hxFromBytes(b:haxe.io.Bytes):Buffer return new Buffer(b);
	public function toString():String return data == null ? "" : data.toString();
	public function hxToBytes():haxe.io.Bytes return data == null ? haxe.io.Bytes.alloc(0) : data;
}
