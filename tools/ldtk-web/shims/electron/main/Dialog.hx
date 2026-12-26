package electron.main;
class Dialog {
	public static function showErrorBox(title:String, content:String):Void {}
	public static function showOpenDialogSync(win:Dynamic, options:Dynamic):haxe.extern.EitherType<Array<String>, Dynamic> return null;
	public static function showSaveDialogSync(win:Dynamic, options:Dynamic):haxe.extern.EitherType<String, Dynamic> return null;
}
