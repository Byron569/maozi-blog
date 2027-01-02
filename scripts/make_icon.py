"""兼容原有构建命令，图标统一由 mark.svg 生成。"""
from pathlib import Path
from subprocess import run

if __name__ == '__main__':
    run(['node', Path(__file__).with_name('brand-icons.cjs')], check=True)
