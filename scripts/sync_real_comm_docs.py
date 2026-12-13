"""兼容原维护入口。课程章节按当前路线和课程 ID 同步。"""
from sync_curriculum_books import sync_books

if __name__ == '__main__':
    sync_books()
