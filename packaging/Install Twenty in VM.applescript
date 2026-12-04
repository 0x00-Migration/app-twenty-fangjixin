on run
	set archivePath to POSIX path of (choose file with prompt "选择从同一次构建下载的 twenty-dopame 系统包（.pkg.tar.zst）")
	set choice to button returned of (display dialog "将 Twenty 安装到本机已启动的 Dopame 测试虚拟机。使用 acdev 默认目录，或选择启动该虚拟机时使用的目录。" with title "安装 Twenty" buttons {"取消", "选择目录…", "默认虚拟机"} default button "默认虚拟机" cancel button "取消")
	set vmDirectory to ""
	if choice is "选择目录…" then set vmDirectory to POSIX path of (choose folder with prompt "选择 acdev 虚拟机目录（内含 run 文件夹）")
	with timeout of 900 seconds
		my installTwenty(archivePath, vmDirectory)
	end timeout
	display dialog "Twenty 已安装。在 Dopame 桌面启动器中搜索 Twenty。如果当前会话尚未显示它，请注销后重新登录。" with title "安装完成" buttons {"好"} default button "好"
end run

on installTwenty(archivePath, vmDirectory)
	-- Finder does not inherit a terminal's PATH. Include the standard Bun and Homebrew locations.
	set hostPath to do shell script "printf %s \"${BUN_INSTALL:-$HOME/.bun}/bin:/opt/homebrew/bin:/usr/local/bin:$PATH\""
	set cliPath to do shell script "PATH=" & quoted form of hostPath & "; export PATH; for cli in \"$HOME/.acdev/versions/1.2.3/bin/acdev\" \"$HOME/.acdev/bin/acdev\"; do if [ -x \"$cli\" ]; then printf %s \"$cli\"; exit 0; fi; done; command -v acdev"
	set cli to "PATH=" & quoted form of hostPath & " " & quoted form of cliPath
	if vmDirectory is not "" then set cli to "ACDEV_VM_DIR=" & quoted form of vmDirectory & " " & cli
	if paragraph 1 of (do shell script cli & " --version") is not "1.2.3" then error "请使用比赛指定的 acdev 1.2.3。"
	if (do shell script cli & " vm run -- 'uname -m'") is not "x86_64" then error "这个系统包需要 x86_64 Dopame 虚拟机。请选择 x86_64 虚拟机。"
	set expectedDigest to word 1 of (do shell script "/usr/bin/shasum -a 256 -- " & quoted form of archivePath)
	-- The host SDK authenticates to the selected development VM. Pacman owns the guest files.
	set staging to do shell script cli & " vm run -- " & quoted form of "mktemp -d /var/tmp/twenty-install.XXXXXXXX"
	set guestFile to staging & "/twenty.pkg.tar.zst"
	set cleanup to "rm -f -- " & quoted form of guestFile & " && rmdir -- " & quoted form of staging
	try
		do shell script cli & " vm push " & quoted form of archivePath & " " & quoted form of guestFile
		set installCommand to "set -e
pkg=" & quoted form of guestFile & "
readback=$(sha256sum -- \"$pkg\")
[ \"${readback%% *}\" = " & quoted form of expectedDigest & " ] || { echo '传输校验失败，请重新选择安装包' >&2; exit 1; }
zstd -tq -- \"$pkg\"
candidate=$(pacman -Qp -- \"$pkg\")
[ \"${candidate%% *}\" = twenty-dopame ] || { echo '请选择 Twenty 的系统包' >&2; exit 1; }
if installed=$(pacman -Q twenty-dopame 2>/dev/null); then
  [ \"$(vercmp \"${candidate#* }\" \"${installed#* }\")\" -ge 0 ] || { echo '已安装较新的 Twenty，请选择相同或更新的版本' >&2; exit 1; }
fi
pacman -U --noconfirm -- \"$pkg\""
		do shell script cli & " vm run -- " & quoted form of installCommand
	on error errorText number errorNumber
		try
			do shell script cli & " vm run -- " & quoted form of cleanup
		end try
		error errorText number errorNumber
	end try
	do shell script cli & " vm run -- " & quoted form of cleanup
end installTwenty
